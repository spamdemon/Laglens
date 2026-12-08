--!strict
-- Messages from the Kakusei app to every live server (announcements and
-- kicks), through Roblox's MessagingService. Only someone with your game's
-- Open Cloud API key, or your own servers, can send them.

local HttpService = game:GetService("HttpService")
local MessagingService = game:GetService("MessagingService")
local Players = game:GetService("Players")

local Config = require(script.Parent.Config)
local Remotes = require(script.Parent.Remotes)

local Link = {}

Link.TOPIC_ANNOUNCE = "KakuseiAnnounce"
Link.TOPIC_KICK = "KakuseiKick"

local MAX_TEXT = 200
local DEFAULT_KICK = "You were removed from this game by its admin."

local function decodeJson(text: string): unknown
	return HttpService:JSONDecode(text)
end

-- A message's data as a table: messages from the app arrive as JSON text,
-- messages from other servers as tables.
function Link.decode(raw: unknown, decode: ((string) -> unknown)?): { [string]: unknown }?
	local value = raw
	if typeof(raw) == "string" then
		if #raw > 1024 then
			return nil
		end
		local ok, decoded = pcall(decode or decodeJson, raw)
		value = if ok then decoded else nil
	end
	if typeof(value) ~= "table" then
		return nil
	end
	return value :: { [string]: unknown }
end

local function clip(text: string, max: number): string
	if utf8.len(text) == nil then
		return ""
	end
	if (utf8.len(text) :: number) <= max then
		return text
	end
	local cut = utf8.offset(text, max + 1)
	return if cut then string.sub(text, 1, cut - 1) else text
end

-- (text, from) of an announcement, or nil if the message isn't one.
function Link.parseAnnounce(raw: unknown, decode: ((string) -> unknown)?): (string?, string?)
	local data = Link.decode(raw, decode)
	if not data then
		return nil, nil
	end
	local text, from = data.text, data.from
	if typeof(text) ~= "string" then
		return nil, nil
	end
	local clean = clip(string.gsub(text, "^%s+", ""), MAX_TEXT)
	if clean == "" then
		return nil, nil
	end
	return clean, if typeof(from) == "string" and from ~= "" then clip(from, 40) else "Kakusei"
end

-- (userId, reason) of a kick request, or nil if the message isn't one.
function Link.parseKick(raw: unknown, decode: ((string) -> unknown)?): (number?, string?)
	local data = Link.decode(raw, decode)
	if not data then
		return nil, nil
	end
	local id, reason = data.userId, data.reason
	if typeof(id) ~= "number" or id ~= id or id <= 0 or id > 2 ^ 53 or math.floor(id) ~= id then
		return nil, nil
	end
	local text = if typeof(reason) == "string" then clip(reason, MAX_TEXT) else ""
	return id, if text ~= "" then text else DEFAULT_KICK
end

local function subscribe(topic: string, handler: (unknown) -> ())
	task.spawn(function()
		local delaySeconds = 2
		for _ = 1, 6 do
			local ok, err = pcall(function()
				MessagingService:SubscribeAsync(topic, function(message)
					handler(message.Data)
				end)
			end)
			if ok then
				return
			end
			warn(`Kakusei: couldn't listen for {topic} ({err}); trying again.`)
			task.wait(delaySeconds)
			delaySeconds = math.min(delaySeconds * 2, 60)
		end
	end)
end

function Link.showAnnouncement(text: string, from: string)
	Remotes.Announce:FireAllClients(text, from)
end

function Link.start()
	if Config.announcements then
		subscribe(Link.TOPIC_ANNOUNCE, function(raw)
			local text, from = Link.parseAnnounce(raw)
			if text and from then
				Link.showAnnouncement(text, from)
			end
		end)
	end
	if Config.remoteKicks then
		subscribe(Link.TOPIC_KICK, function(raw)
			local userId, reason = Link.parseKick(raw)
			if not userId then
				return
			end
			local player = Players:GetPlayerByUserId(userId)
			if player then
				player:Kick(reason)
			end
		end)
	end
end

-- Sends an announcement to every server (this one too). Falls back to just
-- this server if MessagingService is unavailable.
function Link.announceEverywhere(text: string, from: string)
	local ok = pcall(function()
		MessagingService:PublishAsync(Link.TOPIC_ANNOUNCE, { text = text, from = from })
	end)
	if not ok or not Config.announcements then
		Link.showAnnouncement(text, from)
	end
end

-- Kicks a player from whichever server they're in. Returns false if the
-- message couldn't be sent.
function Link.kickEverywhere(userId: number, reason: string): boolean
	local here = Players:GetPlayerByUserId(userId)
	if here then
		here:Kick(reason)
	end
	local ok = pcall(function()
		MessagingService:PublishAsync(Link.TOPIC_KICK, { userId = userId, reason = reason })
	end)
	return ok
end

return Link
