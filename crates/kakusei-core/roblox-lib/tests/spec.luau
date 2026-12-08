-- Tests for the Kakusei Luau library, run outside Roblox with a small fake of
-- the Roblox APIs it uses (fake clock and scheduler, data store, players).
-- The runner provides readfile(path) and loadchunk(source, name, env).

local failures = 0
local passed = 0

local function test(name: string, fn: () -> ())
	local ok, err = pcall(fn)
	if ok then
		passed += 1
	else
		failures += 1
		print(`FAIL {name}: {err}`)
	end
end

local function eq(actual: any, expected: any, what: string?)
	if actual ~= expected then
		error(`{what or "value"}: expected {tostring(expected)}, got {tostring(actual)}`, 2)
	end
end

local function truthy(v: any, what: string)
	if not v then
		error(`expected {what}`, 2)
	end
end

local function deepcopy(v: any): any
	if type(v) ~= "table" then
		return v
	end
	local out = {}
	for k, x in v do
		out[k] = deepcopy(x)
	end
	return out
end

-- ------------------------------------------------------------ fake runtime

local function newWorld(opts: { jobId: string?, studio: boolean?, creatorType: string?, creatorId: number? }?)
	local o = opts or {}
	local world = {}
	world.clock = 1_700_000_000
	world.sleeping = {}
	world.published = {}
	world.subscriptions = {}
	world.bans = {}
	world.unbans = {}
	world.instances = {}
	world.fired = {}

	local function signal()
		local s = { handlers = {} }
		function s:Connect(f)
			table.insert(self.handlers, f)
			return { Disconnect = function() end }
		end
		-- Like Roblox, each handler runs in its own thread.
		function s:Fire(...)
			for _, h in self.handlers do
				world.task.spawn(h, ...)
			end
		end
		function s:Wait() end
		return s
	end
	world.signal = signal

	-- Scheduler: task.wait inside a spawned thread sleeps until advance().
	local task = {}
	function task.spawn(f, ...)
		local co = if type(f) == "thread" then f else coroutine.create(f)
		local ok, err = coroutine.resume(co, ...)
		if not ok then
			error(err, 0)
		end
		return co
	end
	function task.wait(s)
		local seconds = s or 0.03
		if not coroutine.isyieldable() then
			world.clock += seconds
			return seconds
		end
		table.insert(world.sleeping, { co = coroutine.running(), at = world.clock + seconds })
		coroutine.yield()
		return seconds
	end
	function world.advance(seconds: number)
		local target = world.clock + seconds
		while true do
			table.sort(world.sleeping, function(a, b)
				return a.at < b.at
			end)
			local nextUp = world.sleeping[1]
			if not nextUp or nextUp.at > target then
				break
			end
			table.remove(world.sleeping, 1)
			world.clock = math.max(world.clock, nextUp.at)
			local ok, err = coroutine.resume(nextUp.co)
			if not ok then
				error(err, 0)
			end
		end
		world.clock = target
	end
	world.task = task

	local function instance(className: string, name: string?)
		local inst = { ClassName = className, Name = name or className, attributes = {} }
		function inst:IsA(c)
			return c == self.ClassName or c == "Instance"
		end
		function inst:FindFirstChild(n)
			for _, other in world.instances do
				if other.Parent == self and other.Name == n then
					return other
				end
			end
			return nil
		end
		function inst:WaitForChild(n)
			return self:FindFirstChild(n)
		end
		function inst:SetAttribute(k, v)
			self.attributes[k] = v
		end
		function inst:GetAttribute(k)
			return self.attributes[k]
		end
		if className == "RemoteEvent" then
			inst.OnServerEvent = signal()
			inst.OnClientEvent = signal()
			function inst:FireAllClients(...)
				table.insert(world.fired, { remote = self.Name, all = true, args = { ... } })
			end
			function inst:FireClient(player, ...)
				table.insert(world.fired, { remote = self.Name, to = player, args = { ... } })
			end
		end
		table.insert(world.instances, inst)
		return inst
	end
	world.instance = instance

	local Players = {
		PlayerAdded = signal(),
		PlayerRemoving = signal(),
		MaxPlayers = 16,
		list = {},
	}
	function Players:GetPlayers()
		local out = {}
		for _, p in self.list do
			if p.Parent ~= nil then
				table.insert(out, p)
			end
		end
		return out
	end
	function Players:GetPlayerByUserId(id)
		for _, p in self:GetPlayers() do
			if p.UserId == id then
				return p
			end
		end
		return nil
	end
	function Players:BanAsync(config)
		table.insert(world.bans, config)
	end
	function Players:UnbanAsync(config)
		table.insert(world.unbans, config)
	end
	function Players:GetUserIdFromNameAsync(name)
		if name == "ghost" then
			error("user not found")
		end
		return 777
	end
	world.Players = Players

	function world.join(id: number, name: string, display: string?)
		local p = {
			UserId = id,
			Name = name,
			DisplayName = display or name,
			Parent = Players,
			Chatted = signal(),
			Character = nil,
			rank = 0,
		}
		function p:Kick(message)
			self.kicked = message or ""
			self.Parent = nil
		end
		function p:GetNetworkPing()
			return 0.08
		end
		function p:GetRankInGroup()
			return self.rank
		end
		function p:LoadCharacter()
			self.respawned = true
		end
		table.insert(Players.list, p)
		Players.PlayerAdded:Fire(p)
		return p
	end
	function world.leave(p)
		p.Parent = nil
		Players.PlayerRemoving:Fire(p)
	end

	-- One data store shared by every world that's given it, like Roblox's.
	world.dataStore = nil
	local DataStoreService = {}
	function DataStoreService:GetDataStore(_name)
		return world.dataStore
	end

	local MessagingService = {}
	function MessagingService:SubscribeAsync(topic, callback)
		world.subscriptions[topic] = callback
		return { Disconnect = function() end }
	end
	function MessagingService:PublishAsync(topic, data)
		table.insert(world.published, { topic = topic, data = data })
		local cb = world.subscriptions[topic]
		if cb then
			cb({ Data = data, Sent = world.clock })
		end
	end

	local TextService = {}
	function TextService:FilterStringAsync(text)
		return {
			GetNonChatStringForBroadcastAsync = function()
				return (string.gsub(text, "badword", "#######"))
			end,
		}
	end

	local HttpService = {}
	function HttpService:GenerateGUID()
		return "guid"
	end
	function HttpService:JSONDecode(text)
		error("not JSON: " .. text)
	end

	local RunService = { Heartbeat = signal(), RenderStepped = signal() }
	function RunService:IsStudio()
		return o.studio == true
	end

	local services = {
		Players = Players,
		ReplicatedStorage = instance("ReplicatedStorage"),
		RunService = RunService,
		DataStoreService = DataStoreService,
		MessagingService = MessagingService,
		MemoryStoreService = {},
		TextService = TextService,
		HttpService = HttpService,
		TweenService = {},
		Lighting = instance("Lighting"),
	}
	world.services = services

	local Enum = {
		CreatorType = { User = "User", Group = "Group" },
		TextFilterContext = { PublicChat = "PublicChat" },
	}
	world.game = {
		JobId = o.jobId or "job-1",
		CreatorType = if o.creatorType == "Group" then Enum.CreatorType.Group else Enum.CreatorType.User,
		CreatorId = o.creatorId or 42,
		PlaceVersion = 7,
		closing = {},
	}
	function world.game:GetService(name)
		return assert(services[name], "no fake for service " .. name)
	end
	function world.game:BindToClose(f)
		table.insert(self.closing, f)
	end

	local function value(...)
		return { ... }
	end
	world.env = {
		game = world.game,
		task = task,
		Enum = Enum,
		Instance = { new = instance },
		Color3 = { fromRGB = value, new = value },
		UDim2 = { new = value },
		UDim = { new = value },
		Vector2 = { new = value },
		CFrame = { new = value },
		workspace = instance("Workspace"),
		os = {
			time = function()
				return math.floor(world.clock)
			end,
			clock = function()
				return world.clock
			end,
		},
		warn = function(...)
			world.lastWarning = table.concat({ ... }, " ")
		end,
	}

	-- Loads library files with `script.Parent` pointing at their folder and
	-- `require` resolving siblings, once each.
	local cache = {}
	local function folderFor(side: string)
		return setmetatable({}, {
			__index = function(_, name)
				return { side = side, name = name }
			end,
		})
	end
	local function load(side: string, name: string)
		local key = side .. "/" .. name
		if cache[key] ~= nil then
			return cache[key]
		end
		local env = setmetatable({
			script = { Parent = folderFor(side), Name = name },
			require = function(ref)
				return load(ref.side, ref.name)
			end,
		}, { __index = function(_, k)
			local v = world.env[k]
			if v ~= nil then
				return v
			end
			return (_G :: any)[k]
		end })
		local file = `{side}/{name}.luau`
		local fn = loadchunk(readfile(file), file, env)
		local result = fn()
		cache[key] = result
		return result
	end
	world.load = load
	return world
end

local function fakeDataStore()
	local store = { data = {}, failNext = 0, calls = 0 }
	function store:UpdateAsync(key, transform)
		self.calls += 1
		if self.failNext > 0 then
			self.failNext -= 1
			error("502: API Services rejected request")
		end
		local new = transform(deepcopy(self.data[key]), nil)
		if new ~= nil then
			self.data[key] = deepcopy(new)
		end
		return new
	end
	return store
end

-- ------------------------------------------------------------ RemoteGuard

test("guard checks reject bad values", function()
	local w = newWorld()
	local Guard = w.load("server", "RemoteGuard")
	local s, n, i = Guard.string(1, 5), Guard.number(0, 10), Guard.int(1, 3)
	eq(s("abc"), true, "short text")
	eq(s(""), false, "empty text")
	eq(s("abcdef"), false, "long text")
	eq(s(5), false, "number as text")
	eq(n(0 / 0), false, "NaN")
	eq(n(math.huge), false, "infinity")
	eq(n(-1), false, "below range")
	eq(n(9.5), true, "in range")
	eq(i(2.5), false, "fraction as int")
	eq(i(3), true, "int")
	eq(Guard.oneOf("Sword", "Bow")("Axe"), false, "not in list")
	eq(Guard.optional(i)(nil), true, "optional nil")
	eq(Guard.boolean()("true"), false, "text as boolean")
	eq(Guard.check({ s, i }, { "ab", 2 }, 2), true, "good call")
	eq(Guard.check({ s, i }, { "ab", 2, "extra" }, 3), false, "extra argument")
	eq(Guard.check({ s, i }, { "ab" }, 1), false, "missing argument")
end)

test("guard rate limit refills over time", function()
	local w = newWorld()
	local Guard = w.load("server", "RemoteGuard")
	local p = {}
	for k = 1, 3 do
		eq(Guard.allow(p, "Buy", 1, 3, 100), true, `burst call {k}`)
	end
	eq(Guard.allow(p, "Buy", 1, 3, 100), false, "over the burst")
	eq(Guard.allow(p, "Buy", 1, 3, 101), true, "a second later")
	eq(Guard.allow(p, "Buy", 1, 3, 101), false, "only one refilled")
	eq(Guard.allow(p, "Sell", 1, 3, 101), true, "separate per remote")
end)

test("guard drops bad remote calls before the handler", function()
	local w = newWorld()
	local Guard = w.load("server", "RemoteGuard")
	local calls = {}
	local remote = Guard.event("BuyItem", { Guard.string(1, 10), Guard.int(1, 5) }, function(_player, item, amount)
		table.insert(calls, { item, amount })
	end)
	eq(remote.Parent.Name, "Remotes", "made in ReplicatedStorage.Remotes")
	local p = w.join(1, "a")
	remote.OnServerEvent:Fire(p, "Sword", 2)
	remote.OnServerEvent:Fire(p, "Sword", 0 / 0)
	remote.OnServerEvent:Fire(p, { "table" }, 1)
	eq(#calls, 1, "only the good call ran")
	eq(Guard.dropped().BuyItem, 2, "dropped count")
	for _ = 1, 20 do
		remote.OnServerEvent:Fire(p, "Sword", 1)
	end
	truthy(#calls < 15, "spam is rate limited")
end)

-- ------------------------------------------------------------ SafeData (pure)

test("claim makes new profiles and fills defaults", function()
	local w = newWorld()
	local SafeData = w.load("server", "SafeData")
	local p = SafeData.claim(nil, "job-1", 100, { coins = 0, inv = {} }, 1, {})
	eq(p.data.coins, 0, "default coins")
	eq(p.lock.jobId, "job-1", "lock owner")
	eq(p.meta.firstJoin, 100, "first join")
	local again = SafeData.claim({ data = { coins = 5 }, version = 1, meta = { firstJoin = 1, lastSave = 1, saves = 3 } }, "job-1", 200, { coins = 0, gems = 0 }, 1, {})
	eq(again.data.coins, 5, "kept coins")
	eq(again.data.gems, 0, "new default filled in")
	eq(again.meta.saves, 3, "meta kept")
end)

test("claim respects fresh locks and takes stale ones", function()
	local w = newWorld()
	local SafeData = w.load("server", "SafeData")
	local stored = { data = {}, version = 1, meta = { firstJoin = 1, lastSave = 1, saves = 0 }, lock = { jobId = "other", time = 1000 } }
	local p, why = SafeData.claim(stored, "job-1", 1000 + 299, {}, 1, {})
	eq(p, nil, "fresh lock blocks")
	eq(why, "locked", "reason")
	p, why = SafeData.claim(stored, "job-1", 990, {}, 1, {})
	eq(why, "locked", "lock from a clock slightly ahead still counts")
	p = SafeData.claim(stored, "job-1", 1000 + 301, {}, 1, {})
	eq(p.lock.jobId, "job-1", "stale lock taken")
	p = SafeData.claim(stored, "other", 1001, {}, 1, {})
	eq(p.lock.jobId, "other", "same server can reclaim")
end)

test("claim migrates, adopts old saves and refuses newer ones", function()
	local w = newWorld()
	local SafeData = w.load("server", "SafeData")
	local migrations = {
		[1] = function(d)
			d.gems = d.coins // 100
			return d
		end,
	}
	local p = SafeData.claim({ data = { coins = 250 }, version = 1, meta = { firstJoin = 1, lastSave = 1, saves = 0 } }, "j", 5, { coins = 0 }, 3, migrations)
	eq(p.version, 3, "migrated to the newest")
	eq(p.data.gems, 2, "migration ran")
	local legacy = SafeData.claim({ coins = 9 }, "j", 5, { coins = 0, level = 1 }, 2, {})
	eq(legacy.data.coins, 9, "pre-SafeData save kept")
	eq(legacy.data.level, 1, "defaults added to it")
	local _, why = SafeData.claim({ data = {}, version = 4, meta = {} }, "j", 5, {}, 3, {})
	eq(why, "newer", "newer save refused")
	local _, broken = SafeData.claim({ data = {}, version = 1, meta = {} }, "j", 5, {}, 2, {
		[1] = function()
			error("boom")
		end,
	})
	truthy(broken and string.find(broken, "migration failed"), "migration error reported")
end)

test("write keeps the lock owner and counts saves", function()
	local w = newWorld()
	local SafeData = w.load("server", "SafeData")
	local stored = { data = {}, version = 2, meta = { firstJoin = 7, lastSave = 7, saves = 4 }, lock = { jobId = "job-1", time = 7 } }
	local p = SafeData.write(stored, { coins = 1 }, "job-1", 50, false)
	eq(p.meta.saves, 5, "save count")
	eq(p.lock.time, 50, "lock refreshed")
	eq(p.version, 2, "version kept")
	eq(SafeData.write(stored, {}, "job-1", 60, true).lock, nil, "released")
	eq(SafeData.write(stored, {}, "job-2", 60, false), nil, "not ours")
	eq(SafeData.write(nil, {}, "job-1", 60, false), nil, "nothing stored")
end)

test("problem finds data a data store can't save", function()
	local w = newWorld()
	local SafeData = w.load("server", "SafeData")
	eq(SafeData.problem({ coins = 1, list = { 1, 2, 3 }, nested = { a = true } }), nil, "fine data")
	truthy(SafeData.problem({ x = 0 / 0 }), "NaN")
	truthy(SafeData.problem({ [1] = "a", b = "c" }), "mixed keys")
	truthy(SafeData.problem({ [1] = "a", [3] = "c" }), "gaps")
	truthy(SafeData.problem({ f = function() end }), "function")
	local loop = {}
	loop.self = loop
	truthy(SafeData.problem(loop), "cycle")
	local shared = { 1 }
	eq(SafeData.problem({ a = shared, b = shared }), nil, "shared table is fine")
end)

-- ------------------------------------------------------------ SafeData (lifecycle)

test("player data loads, autosaves and is released on leave", function()
	local w = newWorld()
	w.dataStore = fakeDataStore()
	local SafeData = w.load("server", "SafeData")
	local store = SafeData.new("PlayerData", { coins = 0 })
	local p = w.join(1001, "alex")
	local data = store:get(p)
	truthy(data, "loaded right away")
	eq(w.dataStore.data.Player_1001.lock.jobId, "job-1", "locked by this server")
	data.coins = 50
	w.advance(61)
	eq(w.dataStore.data.Player_1001.data.coins, 50, "autosaved")
	eq(w.dataStore.data.Player_1001.meta.saves, 1, "one save")
	w.leave(p)
	eq(w.dataStore.data.Player_1001.lock, nil, "lock released on leave")
	eq(store:get(p), nil, "forgotten after leaving")
	w.advance(120)
	eq(w.dataStore.data.Player_1001.meta.saves, 2, "no saves after leaving")
end)

test("a second server waits for the lock instead of duplicating", function()
	local shared = fakeDataStore()
	local a = newWorld({ jobId = "server-a" })
	a.dataStore = shared
	local b = newWorld({ jobId = "server-b" })
	b.dataStore = shared
	b.clock = a.clock
	local storeA = a.load("server", "SafeData").new("PlayerData", { coins = 0 })
	local storeB = b.load("server", "SafeData").new("PlayerData", { coins = 0 })

	local inA = a.join(5, "sam")
	storeA:get(inA).coins = 99
	local inB = b.join(5, "sam")
	eq(storeB:get(inB), nil, "not loaded while server A holds it")
	b.advance(30)
	truthy(inB.kicked and string.find(inB.kicked, "still saving"), "asked to rejoin")

	a.leave(inA)
	b.clock = a.clock + 31
	local again = b.join(5, "sam")
	eq(storeB:get(again).coins, 99, "server B sees what server A saved")
end)

test("a server that lost the lock stops saving and kicks", function()
	local w = newWorld()
	w.dataStore = fakeDataStore()
	local store = w.load("server", "SafeData").new("PlayerData", { coins = 0 })
	local p = w.join(9, "kim")
	w.dataStore.data.Player_9.lock = { jobId = "someone-else", time = w.clock }
	w.dataStore.data.Player_9.data.coins = 1234
	store:get(p).coins = 1
	w.advance(61)
	eq(w.dataStore.data.Player_9.data.coins, 1234, "other server's data not overwritten")
	truthy(p.kicked, "kicked")
	eq(store:get(p), nil, "session dropped")
end)

test("failed loads retry, then kick instead of using empty data", function()
	local w = newWorld()
	w.dataStore = fakeDataStore()
	w.dataStore.data.Player_3 = { data = { coins = 500 }, version = 1, meta = { firstJoin = 1, lastSave = 1, saves = 1 } }
	w.dataStore.failNext = 2
	local store = w.load("server", "SafeData").new("PlayerData", { coins = 0 })
	local p = w.join(3, "lee")
	eq(store:get(p), nil, "not loaded after a failure")
	w.advance(5)
	eq(store:get(p).coins, 500, "loaded on retry with the real save")

	w.dataStore.failNext = 100
	local q = w.join(4, "max")
	w.advance(60)
	truthy(q.kicked and string.find(q.kicked, "couldn't load"), "kicked after giving up")
	eq(w.dataStore.data.Player_4, nil, "nothing written for them")
end)

test("in Studio without data store access it plays offline", function()
	local w = newWorld({ studio = true })
	w.dataStore = fakeDataStore()
	w.dataStore.failNext = 100
	local store = w.load("server", "SafeData").new("PlayerData", { coins = 3 })
	local p = w.join(1, "dev")
	eq(store:get(p).coins, 3, "defaults to play with")
	truthy(w.lastWarning and string.find(w.lastWarning, "Studio"), "explains why")
	w.leave(p)
	eq(store:get(p), nil, "released")
end)

test("server shutdown saves everyone", function()
	local w = newWorld()
	w.dataStore = fakeDataStore()
	local store = w.load("server", "SafeData").new("PlayerData", { coins = 0 })
	local p1, p2 = w.join(11, "a"), w.join(12, "b")
	store:get(p1).coins, store:get(p2).coins = 1, 2
	for _, f in w.game.closing do
		f()
	end
	eq(w.dataStore.data.Player_11.data.coins, 1, "first saved")
	eq(w.dataStore.data.Player_12.data.coins, 2, "second saved")
	eq(w.dataStore.data.Player_12.lock, nil, "released")
end)

-- ------------------------------------------------------------ Link

local function decoder(map)
	return function(text)
		local v = map[text]
		if v == nil then
			error("bad json")
		end
		return v
	end
end

test("link parses announcements and kicks defensively", function()
	local w = newWorld()
	local Link = w.load("server", "Link")
	local d = decoder({ ['{"text":"Hi"}'] = { text = "Hi" } })
	eq(Link.parseAnnounce('{"text":"Hi"}', d), "Hi", "from JSON text")
	eq(select(2, Link.parseAnnounce({ text = "Hi" })), "Kakusei", "default sender")
	eq(Link.parseAnnounce("not json", d), nil, "bad JSON ignored")
	eq(Link.parseAnnounce({ text = "   " }), nil, "blank ignored")
	eq(#Link.parseAnnounce({ text = string.rep("x", 500) }), 200, "clipped")
	eq(Link.parseKick({ userId = 12, reason = "" }), 12, "kick id")
	eq(select(2, Link.parseKick({ userId = 12 })), "You were removed from this game by its admin.", "default reason")
	eq(Link.parseKick({ userId = -1 }), nil, "negative id")
	eq(Link.parseKick({ userId = 1.5 }), nil, "fractional id")
	eq(Link.parseKick({ userId = 0 / 0 }), nil, "NaN id")
	eq(Link.parseKick({ userId = "12" }), nil, "text id")
end)

test("link kicks and announces from app messages", function()
	local w = newWorld()
	local Link = w.load("server", "Link")
	local p = w.join(55, "target")
	Link.start()
	w.subscriptions.KakuseiKick({ Data = { userId = 55, reason = "Exploiting" } })
	eq(p.kicked, "Exploiting", "kicked with the reason")
	w.subscriptions.KakuseiAnnounce({ Data = { text = "Update in 5 minutes", from = "Kakusei" } })
	local last = w.fired[#w.fired]
	eq(last.remote, "Announce", "announce remote")
	eq(last.args[1], "Update in 5 minutes", "text sent to everyone")
end)

-- ------------------------------------------------------------ admin

test("admin rule", function()
	local w = newWorld()
	local Admins = w.load("server", "Admins")
	local base = {
		userId = 10,
		studio = false,
		ownerUserId = 0,
		admins = {},
		creatorIsUser = true,
		creatorId = 42,
		groupId = 0,
		groupMinRank = 254,
		rank = function()
			return 0
		end,
	}
	local function with(changes)
		local f = table.clone(base)
		for k, v in changes do
			f[k] = v
		end
		return Admins.decide(f)
	end
	eq(with({}), false, "stranger")
	eq(with({ studio = true }), true, "anyone in Studio")
	eq(with({ userId = 42 }), true, "game owner")
	eq(with({ ownerUserId = 10 }), true, "owner from Config")
	eq(with({ admins = { [10] = true } }), true, "listed admin")
	eq(with({ groupId = 5, rank = function()
		return 254
	end }), true, "group rank")
	eq(with({ creatorIsUser = false, creatorId = 900, rank = function()
		return 255
	end }), true, "owner of the group that owns the game")
	eq(with({ creatorIsUser = false, creatorId = 900, rank = function()
		return 200
	end }), false, "other group member")
end)

test("command parsing", function()
	local w = newWorld()
	local Cmd = w.load("server", "AdminCommands")
	local c = Cmd.parse(";Kick bob being rude", ";")
	eq(c.name, "kick", "lowercased name")
	eq(c.args[1], "bob", "first argument")
	eq(c.rest(2), "being rude", "rest of the line")
	eq(Cmd.parse("hello", ";"), nil, "not a command")
	eq(Cmd.parse(";", ";"), nil, "just the prefix")
	eq(Cmd.banDuration("3"), 3 * 86400, "days")
	eq(Cmd.banDuration("perm"), -1, "permanent")
	eq(Cmd.banDuration("-2"), nil, "negative")
	eq(Cmd.banDuration("nan"), nil, "not a number")
	local list = { { name = "Bobby", displayName = "B" }, { name = "bob", displayName = "Robert" }, { name = "alice", displayName = "Bobcat" } }
	eq(#Cmd.match(list, "bob"), 1, "exact name wins")
	eq(#Cmd.match(list, "bo"), 3, "prefix of names and display names")
end)

test("commands run only for admins", function()
	local w = newWorld()
	local Cmd = w.load("server", "AdminCommands")
	Cmd.start()
	local owner = w.join(42, "owner")
	local rude = w.join(7, "rudeguy")
	local other = w.join(8, "someone")
	other.Chatted:Fire(";kick rudeguy")
	eq(rude.kicked, nil, "non-admin can't kick")
	owner.Chatted:Fire(";kick rude said a badword")
	eq(rude.kicked, "said a #######", "admin kick with filtered reason")

	local cheater = w.join(9, "cheater")
	owner.Chatted:Fire(";ban cheat 3 flying")
	eq(#w.bans, 1, "ban sent to Roblox")
	eq(w.bans[1].UserIds[1], 9, "right player")
	eq(w.bans[1].Duration, 3 * 86400, "three days")
	eq(w.bans[1].DisplayReason, "flying", "reason")
	eq(cheater.kicked, nil, "BanAsync does the removing")
	owner.Chatted:Fire(";ban cheat soon")
	eq(#w.bans, 1, "bad duration refused")
	owner.Chatted:Fire(";unban ghost")
	eq(#w.unbans, 0, "unknown user not unbanned")
	owner.Chatted:Fire(";unban 123")
	eq(w.unbans[1].UserIds[1], 123, "unban by id")

	owner.Chatted:Fire(";announce hello badword world")
	local sent = w.published[#w.published]
	eq(sent.topic, "KakuseiAnnounce", "published to every server")
	eq(sent.data.text, "hello ####### world", "filtered before sending")
end)

-- ------------------------------------------------------------ stats and client

test("server stats report", function()
	local w = newWorld()
	local Stats = w.load("server", "ServerStats")
	local r = Stats.report("job", 3, 16, 1800, 30, { 80, 120 }, { 59.6, 30.2 }, 500, 12)
	eq(r.serverFps, 60, "server fps")
	eq(r.avgPingMs, 100, "average ping")
	eq(r.avgClientFps, 45, "average client fps")
	local empty = Stats.report("job", 0, 16, 0, 30, {}, {}, 1, 12)
	eq(empty.avgPingMs, nil, "no players, no ping")
end)

test("remotes folder carries the client settings", function()
	local w = newWorld()
	local Remotes = w.load("server", "Remotes")
	eq(Remotes.folder.Name, "KakuseiRemotes", "folder name")
	eq(Remotes.folder:GetAttribute("LowFps"), 30, "low fps setting")
	eq(Remotes.Perf.Parent, Remotes.folder, "perf remote inside")
end)

test("smooth mode is offered only after lasting lag", function()
	local w = newWorld()
	local PerfTips = w.load("client", "PerfTips")
	local t = PerfTips.newTracker()
	for _ = 1, 10 do
		eq(PerfTips.step(t, 20, 30), false, "not yet")
	end
	for _ = 1, 4 do
		PerfTips.step(t, 60, 30)
	end
	eq(t.lowSeconds, 2, "good seconds count down")
	local offered = false
	for _ = 1, 13 do
		offered = PerfTips.step(t, 20, 30) or offered
	end
	eq(offered, true, "offered")
	eq(PerfTips.step(t, 5, 30), false, "only once")
	local A = w.load("client", "Announcement")
	eq(A.seconds(12), 12, "game setting used")
	eq(A.seconds(0 / 0), 8, "bad setting ignored")
end)

print(`{passed} passed, {failures} failed`)
if failures > 0 then
	error(`{failures} Luau test(s) failed`)
end
