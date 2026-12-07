//! Ask Kakusei against a local stand-in for the Messages API.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};

use serde_json::{json, Value};

use super::*;

struct Seen {
    headers: Vec<String>,
    body: Value,
}

/// Serves one scripted reply per request and records what was sent.
fn serve(replies: Vec<(u16, String)>) -> (String, Arc<Mutex<Vec<Seen>>>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let seen = Arc::new(Mutex::new(Vec::new()));
    let log = seen.clone();
    std::thread::spawn(move || {
        for (status, body) in replies {
            let Ok((mut stream, _)) = listener.accept() else { return };
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            let mut headers = Vec::new();
            let mut len = 0usize;
            loop {
                let mut line = String::new();
                reader.read_line(&mut line).unwrap();
                let line = line.trim_end().to_string();
                if line.is_empty() {
                    break;
                }
                if let Some(v) = line.to_ascii_lowercase().strip_prefix("content-length:") {
                    len = v.trim().parse().unwrap();
                }
                headers.push(line);
            }
            let mut buf = vec![0; len];
            reader.read_exact(&mut buf).unwrap();
            log.lock().unwrap().push(Seen { headers, body: serde_json::from_slice(&buf).unwrap_or(Value::Null) });
            let kind = if status == 200 { "text/event-stream" } else { "application/json" };
            let reason = if status == 200 { "OK" } else { "Error" };
            let _ = write!(
                stream,
                "HTTP/1.1 {status} {reason}\r\ncontent-type: {kind}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}",
                body.len()
            );
        }
    });
    (base, seen)
}

/// A streamed reply made of the given content blocks.
fn sse(blocks: &[Value], stop: &str, stop_details: Value) -> String {
    let mut out = String::new();
    let mut ev = |name: &str, data: Value| out.push_str(&format!("event: {name}\ndata: {data}\n\n"));
    ev("message_start", json!({"type":"message_start","message":{"id":"msg_1","type":"message","role":"assistant","model":"test-model","content":[],"usage":{"input_tokens":100,"cache_read_input_tokens":50,"output_tokens":1}}}));
    ev("ping", json!({"type":"ping"}));
    for (i, b) in blocks.iter().enumerate() {
        match b["type"].as_str().unwrap() {
            "text" => {
                ev("content_block_start", json!({"type":"content_block_start","index":i,"content_block":{"type":"text","text":""}}));
                let t = b["text"].as_str().unwrap();
                let (a, z) = t.split_at(t.len() / 2);
                for piece in [a, z] {
                    ev("content_block_delta", json!({"type":"content_block_delta","index":i,"delta":{"type":"text_delta","text":piece}}));
                }
            }
            "thinking" => {
                ev("content_block_start", json!({"type":"content_block_start","index":i,"content_block":{"type":"thinking","thinking":"","signature":""}}));
                ev("content_block_delta", json!({"type":"content_block_delta","index":i,"delta":{"type":"thinking_delta","thinking":b["thinking"]}}));
                ev("content_block_delta", json!({"type":"content_block_delta","index":i,"delta":{"type":"signature_delta","signature":b["signature"]}}));
            }
            "tool_use" => {
                ev("content_block_start", json!({"type":"content_block_start","index":i,"content_block":{"type":"tool_use","id":b["id"],"name":b["name"],"input":{}}}));
                let raw = b["raw"].as_str().map(str::to_string).unwrap_or_else(|| b["input"].to_string());
                let (a, z) = raw.split_at(raw.len() / 2);
                for piece in [a, z] {
                    ev("content_block_delta", json!({"type":"content_block_delta","index":i,"delta":{"type":"input_json_delta","partial_json":piece}}));
                }
            }
            _ => ev("content_block_start", json!({"type":"content_block_start","index":i,"content_block":b})),
        }
        ev("content_block_stop", json!({"type":"content_block_stop","index":i}));
    }
    ev("message_delta", json!({"type":"message_delta","delta":{"stop_reason":stop,"stop_details":stop_details},"usage":{"output_tokens":40}}));
    ev("message_stop", json!({"type":"message_stop"}));
    out
}

fn thinking(t: &str, sig: &str) -> Value {
    json!({"type":"thinking","thinking":t,"signature":sig})
}
fn text(t: &str) -> Value {
    json!({"type":"text","text":t})
}

struct FakeTools {
    ran: Mutex<Vec<(String, Value)>>,
}

impl ToolRunner for FakeTools {
    fn definitions(&self) -> Value {
        json!([{ "name": "scan_pc", "description": "d", "input_schema": {"type":"object"} }])
    }
    fn label(&self, _: &str) -> String {
        "Scanning your PC".into()
    }
    fn run(&self, name: &str, input: &Value) -> Result<String, String> {
        self.ran.lock().unwrap().push((name.to_string(), input.clone()));
        Ok(r#"{"score":71}"#.into())
    }
}

struct Run {
    chat: Chat,
    result: Result<AskResult, String>,
    events: Vec<AskEvent>,
    seen: Vec<Seen>,
    tools: Arc<FakeTools>,
}

fn ask(replies: Vec<(u16, String)>, chat: Chat, question: &str) -> Run {
    let (base, seen) = serve(replies);
    let client = Client::with_base(&base, "sk-test".into()).unwrap();
    let tools = Arc::new(FakeTools { ran: Mutex::new(vec![]) });
    let mut chat = chat;
    let mut events = Vec::new();
    let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
    let result = rt.block_on(chat.ask(&client, question, Effort::Medium, tools.clone(), &AtomicBool::new(false), &mut |e| events.push(e)));
    let seen = std::mem::take(&mut *seen.lock().unwrap());
    Run { chat, result, events, seen, tools }
}

#[test]
fn answers_and_keeps_reasoning_for_the_next_turn() {
    let reply = sse(&[thinking("Looking at the question", "sig1"), text("Your PC is fine.")], "end_turn", Value::Null);
    let r = ask(vec![(200, reply)], Chat::new(), "  Is my PC ok?  ");
    let res = r.result.unwrap();
    assert_eq!(res.outcome, Outcome::Done);
    assert_eq!(res.usage.input_tokens, 100);
    assert_eq!(res.usage.cache_read_tokens, 50);
    assert_eq!(res.usage.output_tokens, 40);
    assert!(res.cost_usd > 0.0);

    let texts: String = r.events.iter().filter_map(|e| if let AskEvent::Text { text } = e { Some(text.as_str()) } else { None }).collect();
    assert_eq!(texts, "Your PC is fine.");
    assert!(r.events.contains(&AskEvent::Thinking { text: "Looking at the question".into() }));

    // History: the question, then the answer with its signed reasoning intact.
    assert_eq!(r.chat.messages.len(), 2);
    assert_eq!(r.chat.messages[0]["content"][0]["text"], "Is my PC ok?");
    assert_eq!(r.chat.messages[1]["content"][0], thinking("Looking at the question", "sig1"));
    assert_eq!(r.chat.messages[1]["content"][1], text("Your PC is fine."));

    // The request: model settings, headers, streaming, caching, fallbacks.
    let req = &r.seen[0];
    let has = |h: &str| req.headers.iter().any(|l| l.to_ascii_lowercase() == h);
    assert!(has("x-api-key: sk-test"));
    assert!(has(&format!("anthropic-version: {API_VERSION}")));
    assert!(has(&format!("anthropic-beta: {BETAS}")));
    assert_eq!(req.body["model"], MODEL);
    assert_eq!(req.body["stream"], true);
    assert_eq!(req.body["fallbacks"], "default");
    assert_eq!(req.body["thinking"]["type"], "adaptive");
    assert_eq!(req.body["output_config"]["effort"], "medium");
    assert_eq!(req.body["cache_control"]["type"], "ephemeral");
    assert!(req.body.get("temperature").is_none());
}

#[test]
fn runs_tools_then_answers_and_only_appends() {
    let first = sse(
        &[thinking("I should scan", "sigA"), json!({"type":"tool_use","id":"toolu_1","name":"scan_pc","input":{"deep":true}})],
        "tool_use",
        Value::Null,
    );
    let second = sse(&[thinking("Score is 71", "sigB"), text("Your score is 71.")], "end_turn", Value::Null);
    let third = sse(&[text("Sure.")], "end_turn", Value::Null);
    let r = ask(vec![(200, first), (200, second)], Chat::new(), "Why is my PC slow?");
    assert_eq!(r.result.unwrap().outcome, Outcome::Done);
    assert_eq!(*r.tools.ran.lock().unwrap(), vec![("scan_pc".to_string(), json!({"deep": true}))]);
    assert!(r.events.iter().any(|e| matches!(e, AskEvent::Tool { name, label, .. } if name == "scan_pc" && label == "Scanning your PC")));
    assert!(r.events.iter().any(|e| matches!(e, AskEvent::ToolDone { ok: true, .. })));
    assert!(r.events.contains(&AskEvent::Round));

    // user, assistant(tool_use), user(tool_result), assistant(answer)
    let m = &r.chat.messages;
    assert_eq!(m.len(), 4);
    assert_eq!(m[1]["content"][1]["input"], json!({"deep": true}));
    assert_eq!(m[2]["content"][0]["type"], "tool_result");
    assert_eq!(m[2]["content"][0]["tool_use_id"], "toolu_1");
    assert_eq!(m[2]["content"][0]["content"], r#"{"score":71}"#);
    // The second request repeats the first exactly, then adds to it.
    let (a, b) = (&r.seen[0].body["messages"], &r.seen[1].body["messages"]);
    assert_eq!(a.as_array().unwrap()[..], b.as_array().unwrap()[..1]);
    assert_eq!(r.seen[0].body["system"], r.seen[1].body["system"]);
    assert_eq!(r.seen[0].body["tools"], r.seen[1].body["tools"]);

    // A follow-up question sends the whole earlier conversation unchanged.
    let before = r.chat.messages.clone();
    let r2 = ask(vec![(200, third)], r.chat, "Thanks");
    assert_eq!(r2.seen[0].body["messages"].as_array().unwrap()[..4], before[..]);
    assert_eq!(r2.chat.messages.len(), 6);
}

#[test]
fn bad_tool_json_is_reported_not_run() {
    let first = sse(&[json!({"type":"tool_use","id":"toolu_9","name":"scan_pc","raw":"{\"deep\": tr"})], "tool_use", Value::Null);
    let second = sse(&[text("Done.")], "end_turn", Value::Null);
    let r = ask(vec![(200, first), (200, second)], Chat::new(), "scan");
    assert_eq!(r.result.unwrap().outcome, Outcome::Done);
    assert!(r.tools.ran.lock().unwrap().is_empty());
    let result = &r.chat.messages[2]["content"][0];
    assert_eq!(result["is_error"], true);
    assert!(result["content"].as_str().unwrap().starts_with("INVALID_JSON"));
    assert_eq!(r.chat.messages[1]["content"][0]["input"], json!({}));
}

#[test]
fn a_refusal_leaves_the_chat_as_it_was() {
    let earlier = sse(&[text("Hi!")], "end_turn", Value::Null);
    let r = ask(vec![(200, earlier)], Chat::new(), "hello");
    assert_eq!(r.chat.messages.len(), 2);
    let declined = sse(&[text("Here is how to")], "refusal", json!({"type":"refusal","category":"cyber"}));
    let r2 = ask(vec![(200, declined)], r.chat, "something declined");
    let res = r2.result.unwrap();
    assert_eq!(res.outcome, Outcome::Refused);
    assert!(res.message.unwrap().contains("security"));
    assert_eq!(r2.chat.messages.len(), 2, "declined question and partial answer are dropped");
}

#[test]
fn after_a_mid_answer_fallback_the_declined_reasoning_is_left_out() {
    let reply = sse(
        &[
            thinking("first model", "sigX"),
            text("Part one. "),
            json!({"type":"fallback","from":{"model":"model-a"},"to":{"model":"model-b"}}),
            thinking("second model", "sigY"),
            text("Part two."),
        ],
        "end_turn",
        Value::Null,
    );
    let r = ask(vec![(200, reply)], Chat::new(), "q");
    assert_eq!(r.result.unwrap().outcome, Outcome::Done);
    assert!(r.events.contains(&AskEvent::Fallback { from: "model-a".into(), to: "model-b".into() }));
    let kinds: Vec<&str> = r.chat.messages[1]["content"].as_array().unwrap().iter().map(|b| b["type"].as_str().unwrap()).collect();
    assert_eq!(kinds, ["text", "fallback", "thinking", "text"]);
    assert_eq!(r.chat.messages[1]["content"][2]["signature"], "sigY");
}

#[test]
fn http_errors_are_plain_english_and_leave_the_chat_alone() {
    let r = ask(vec![(401, r#"{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}"#.into())], Chat::new(), "q");
    assert!(r.result.unwrap_err().contains("didn't accept your API key"));
    assert!(r.chat.is_empty());

    let low = r#"{"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API."}}"#;
    let r = ask(vec![(400, low.into())], Chat::new(), "q");
    assert!(r.result.unwrap_err().contains("credit balance is too low"));
}

#[test]
fn retries_when_busy_before_the_answer_starts() {
    let busy = r#"{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}"#.to_string();
    let ok = sse(&[text("Answer.")], "end_turn", Value::Null);
    let r = ask(vec![(529, busy.clone()), (529, busy), (200, ok)], Chat::new(), "q");
    assert_eq!(r.result.unwrap().outcome, Outcome::Done);
    assert_eq!(r.seen.len(), 3);

    let busy = r#"{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}"#.to_string();
    let r = ask(vec![(529, busy.clone()), (529, busy.clone()), (529, busy)], Chat::new(), "q");
    assert!(r.result.unwrap_err().contains("busy"));
}

#[test]
fn a_cut_off_answer_keeps_its_text() {
    let reply = sse(&[thinking("t", "s"), text("A long answer")], "max_tokens", Value::Null);
    let r = ask(vec![(200, reply)], Chat::new(), "q");
    assert_eq!(r.result.unwrap().outcome, Outcome::CutOff);
    assert_eq!(r.chat.messages.len(), 2);
}

#[test]
fn sse_parser_handles_split_chunks_and_crlf() {
    let mut p = sse::Parser::default();
    let raw = "event: a\r\ndata: {\"x\":\"é\"}\r\n\r\nevent: b\ndata: 1\n\n".as_bytes();
    let mut events = Vec::new();
    for piece in raw.chunks(3) {
        events.extend(p.feed(piece));
    }
    assert_eq!(events.len(), 2);
    assert_eq!(events[0].event, "a");
    assert_eq!(events[0].data, "{\"x\":\"é\"}");
    assert_eq!(events[1].data, "1");
}

#[test]
fn cost_uses_list_prices() {
    let u = Usage { input_tokens: 1_000_000, output_tokens: 100_000, cache_read_tokens: 1_000_000, cache_write_tokens: 0 };
    assert!((u.cost_usd() - (4.0 + 2.0 + 0.2)).abs() < 1e-9);
}
