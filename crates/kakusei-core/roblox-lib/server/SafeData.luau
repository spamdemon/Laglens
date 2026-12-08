--!strict
-- Player data that doesn't get lost or duplicated.
--
--   local SafeData = require(game.ServerScriptService.Server.Kakusei.SafeData)
--
--   local PlayerData = SafeData.new("PlayerData", {
--       coins = 0,
--       inventory = {},
--   })
--
--   -- later, in your own code:
--   local data = PlayerData:waitFor(player)
--   if data then
--       data.coins += 10 -- change it in memory; SafeData saves it
--   end
--
-- It saves every minute, when the player leaves and when the server shuts
-- down. Only one server holds a player's data at a time (a session lock), so
-- rejoining quickly can't duplicate items. If the data can't load, the player
-- is asked to rejoin rather than playing with empty data that would replace
-- their real save.
--
-- Changing the shape later: raise `version` and add a step that turns the
-- previous version into the new one. A version with no step just gets any new
-- default values filled in.
--
--   SafeData.new("PlayerData", defaults, {
--       version = 2,
--       migrations = {
--           [1] = function(data) data.gems = data.coins // 100 return data end,
--       },
--   })
--
-- Data saved before you used SafeData counts as version 0 and is kept.
--
-- Each player's save is the entry "Player_<UserId>" shaped
-- { data, version, lock, meta }. The Kakusei app's Player data tab reads it
-- and shows when a live server holds it.

local Players = game:GetService("Players")
local DataStoreService = game:GetService("DataStoreService")
local HttpService = game:GetService("HttpService")
local RunService = game:GetService("RunService")

export type Data = { [string]: any }
export type Lock = { jobId: string, time: number }
export type Meta = { firstJoin: number, lastSave: number, saves: number }
export type Profile = { data: Data, version: number, lock: Lock?, meta: Meta }
export type Migrations = { [number]: (Data) -> Data }
export type Options = {
	version: number?,
	migrations: Migrations?,
	autosaveSeconds: number?,
	keyPrefix: string?,
}

local SafeData = {}

-- A lock older than this belongs to a server that crashed. The Kakusei app
-- uses the same number to say a player is in game.
SafeData.LOCK_STALE_SECONDS = 300

-- ------------------------------------------------------------ pure parts

function SafeData.deepCopy<T>(value: T): T
	if typeof(value) ~= "table" then
		return value
	end
	local out = {}
	for k, v in value :: any do
		out[SafeData.deepCopy(k)] = SafeData.deepCopy(v)
	end
	return out :: any
end

function SafeData.isProfile(v: unknown): boolean
	if typeof(v) ~= "table" then
		return false
	end
	local t = v :: { [string]: unknown }
	return typeof(t.data) == "table" and typeof(t.meta) == "table" and typeof(t.version) == "number"
end

local function freshMeta(now: number): Meta
	return { firstJoin = now, lastSave = now, saves = 0 }
end

-- Works out the profile to write when a server takes a player's data, or
-- nil and why not: "locked" (another server has it), "newer" (saved by a
-- newer version of the game) or "migration failed: ...".
function SafeData.claim(
	stored: unknown,
	jobId: string,
	now: number,
	defaults: Data,
	version: number,
	migrations: Migrations
): (Profile?, string?)
	local p: Profile
	if stored == nil then
		p = { data = SafeData.deepCopy(defaults), version = version, meta = freshMeta(now) }
	elseif SafeData.isProfile(stored) then
		local s = SafeData.deepCopy(stored) :: Profile
		local lock = s.lock
		if typeof(lock) == "table" and lock.jobId ~= jobId and typeof(lock.time) == "number" then
			-- A time slightly in the future (another server's clock) still counts.
			if now - lock.time < SafeData.LOCK_STALE_SECONDS then
				return nil, "locked"
			end
		end
		if s.version > version then
			return nil, "newer"
		end
		p = s
	else
		-- Saved before SafeData: keep it all as version 0.
		local data: Data = if typeof(stored) == "table" then SafeData.deepCopy(stored :: Data) else { value = stored }
		p = { data = data, version = 0, meta = freshMeta(now) }
	end

	while p.version < version do
		local step = migrations[p.version]
		if step then
			local ok, result = pcall(step, p.data)
			if not ok then
				return nil, `migration failed: from version {p.version}: {result}`
			end
			if typeof(result) ~= "table" then
				return nil, `migration failed: step from version {p.version} didn't return the data`
			end
			p.data = result
		end
		p.version += 1
	end

	for k, v in defaults do
		if p.data[k] == nil then
			p.data[k] = SafeData.deepCopy(v)
		end
	end
	p.lock = { jobId = jobId, time = now }
	return p, nil
end

-- Works out the profile to write when saving, or nil if this server no
-- longer holds the lock (another server took over).
function SafeData.write(stored: unknown, data: Data, jobId: string, now: number, release: boolean): Profile?
	if not SafeData.isProfile(stored) then
		return nil
	end
	local s = stored :: Profile
	local lock = s.lock
	if typeof(lock) ~= "table" or lock.jobId ~= jobId then
		return nil
	end
	local saves = if typeof(s.meta.saves) == "number" then s.meta.saves else 0
	local firstJoin = if typeof(s.meta.firstJoin) == "number" then s.meta.firstJoin else now
	return {
		data = data,
		version = s.version,
		lock = if release then nil else { jobId = jobId, time = now },
		meta = { firstJoin = firstJoin, lastSave = now, saves = saves + 1 },
	}
end

-- The first thing in `data` a data store can't save properly, or nil.
function SafeData.problem(data: unknown, path: string?, seen: { [any]: boolean }?): string?
	local here = path or "data"
	local kind = typeof(data)
	if kind == "string" or kind == "boolean" then
		return nil
	end
	if kind == "number" then
		local n = data :: number
		if n ~= n or n == math.huge or n == -math.huge then
			return `{here} is not a real number`
		end
		return nil
	end
	if kind ~= "table" then
		return `{here} is a {kind}, which can't be saved (store plain values instead)`
	end
	local visited = seen or {}
	if visited[data] then
		return `{here} contains itself`
	end
	visited[data] = true
	local t = data :: { [any]: any }
	local count, stringKeys, numberKeys = 0, 0, 0
	for k, v in t do
		count += 1
		if typeof(k) == "string" then
			stringKeys += 1
		elseif typeof(k) == "number" then
			numberKeys += 1
		else
			return `{here} has a {typeof(k)} key`
		end
		local inner = SafeData.problem(v, `{here}.{tostring(k)}`, visited)
		if inner then
			return inner
		end
	end
	if stringKeys > 0 and numberKeys > 0 then
		return `{here} mixes text keys and number keys`
	end
	if numberKeys > 0 and #t ~= count then
		return `{here} is a list with gaps (or non-whole-number keys)`
	end
	visited[data] = nil
	return nil
end

-- ------------------------------------------------------------ the store

local jobId = if game.JobId ~= "" then game.JobId else "studio-" .. HttpService:GenerateGUID(false)

type Session = { data: Data, saving: boolean, released: boolean, offline: boolean, warned: boolean }

local Store = {}
Store.__index = Store

export type Store = typeof(setmetatable(
	{} :: {
		name: string,
		defaults: Data,
		version: number,
		migrations: Migrations,
		autosaveSeconds: number,
		keyPrefix: string,
		sessions: { [Player]: Session },
		callbacks: { (Player, Data) -> () },
		dataStore: DataStore,
	},
	Store
))

function SafeData.new(name: string, defaults: Data, options: Options?): Store
	local o: Options = options or {}
	local self = setmetatable({
		name = name,
		defaults = SafeData.deepCopy(defaults),
		version = o.version or 1,
		migrations = o.migrations or {},
		autosaveSeconds = o.autosaveSeconds or 60,
		keyPrefix = o.keyPrefix or "Player_",
		sessions = {},
		callbacks = {},
		dataStore = DataStoreService:GetDataStore(name),
	}, Store)

	Players.PlayerAdded:Connect(function(player)
		self:_load(player)
	end)
	for _, player in Players:GetPlayers() do
		task.spawn(self._load, self, player)
	end
	Players.PlayerRemoving:Connect(function(player)
		self:_save(player, true)
	end)
	game:BindToClose(function()
		self:_saveAll()
	end)
	return self
end

-- The player's data, if it has loaded.
function Store.get(self: Store, player: Player): Data?
	local s = self.sessions[player]
	return if s and not s.released then s.data else nil
end

-- Waits until the player's data has loaded (nil if they leave or it takes
-- longer than `timeout` seconds, 30 by default).
function Store.waitFor(self: Store, player: Player, timeout: number?): Data?
	local deadline = os.clock() + (timeout or 30)
	while os.clock() < deadline and player.Parent ~= nil do
		local data = self:get(player)
		if data then
			return data
		end
		task.wait(0.1)
	end
	return self:get(player)
end

-- Runs `callback(player, data)` for each player whose data loads (and for
-- those already loaded).
function Store.onLoaded(self: Store, callback: (Player, Data) -> ())
	table.insert(self.callbacks, callback)
	for player, s in self.sessions do
		if not s.released then
			task.spawn(callback, player, s.data)
		end
	end
end

-- Saves now instead of waiting for the next autosave.
function Store.saveNow(self: Store, player: Player): boolean
	return self:_save(player, false)
end

function Store._key(self: Store, player: Player): string
	return self.keyPrefix .. tostring(player.UserId)
end

function Store._start(self: Store, player: Player, session: Session)
	self.sessions[player] = session
	for _, callback in self.callbacks do
		task.spawn(callback, player, session.data)
	end
	if session.offline then
		return
	end
	task.spawn(function()
		while true do
			task.wait(self.autosaveSeconds)
			if self.sessions[player] ~= session or session.released then
				break
			end
			self:_save(player, false)
		end
	end)
end

function Store._load(self: Store, player: Player)
	local key = self:_key(player)
	local delaySeconds = 1
	local lastReason = "error"
	for attempt = 1, 6 do
		if player.Parent == nil then
			return
		end
		local profile: Profile? = nil
		local reason: string? = nil
		local ok, err = pcall(function()
			self.dataStore:UpdateAsync(key, function(stored: unknown)
				profile, reason = SafeData.claim(stored, jobId, os.time(), self.defaults, self.version, self.migrations)
				if profile then
					return profile, { player.UserId }
				end
				return nil
			end)
		end)
		if ok and profile then
			local session: Session = { data = profile.data, saving = false, released = false, offline = false, warned = false }
			self:_start(player, session)
			if player.Parent == nil then
				-- Left while loading: hand the data straight back.
				self:_save(player, true)
			end
			return
		end
		if ok and reason == "newer" then
			player:Kick("This server is running an older version of the game. Please rejoin.")
			return
		end
		if ok and reason and string.find(reason, "migration failed", 1, true) then
			warn(`SafeData {self.name}: couldn't update {key}'s data: {reason}`)
			player:Kick("Your data couldn't load. Please rejoin; if this keeps happening, tell the game's creator.")
			return
		end
		if not ok then
			warn(`SafeData {self.name}: loading {key} failed (try {attempt}): {err}`)
			if RunService:IsStudio() then
				warn(
					"SafeData: data stores aren't reachable from Studio. Turn on Game Settings → Security → "
						.. "Enable Studio Access to API Services to test saving. Using default data that won't be saved."
				)
				self:_start(player, {
					data = SafeData.deepCopy(self.defaults),
					saving = false,
					released = false,
					offline = true,
					warned = true,
				})
				return
			end
		end
		lastReason = if ok then (reason or "error") else "error"
		if attempt < 6 then
			task.wait(delaySeconds)
			delaySeconds = math.min(delaySeconds * 2, 8)
		end
	end
	if lastReason == "locked" then
		player:Kick("Your data is still saving from your last server. Rejoin in a moment.")
	else
		player:Kick("Your data couldn't load right now. Please rejoin.")
	end
end

-- Saves one player's data (and gives up the lock if `release`). Returns
-- whether it saved.
function Store._save(self: Store, player: Player, release: boolean): boolean
	local session = self.sessions[player]
	if not session or session.released then
		return true
	end
	if session.offline then
		if release then
			session.released = true
			self.sessions[player] = nil
		end
		return true
	end
	while session.saving do
		task.wait(0.1)
	end
	if session.released then
		return true
	end
	session.saving = true

	if not session.warned then
		local problem = SafeData.problem(session.data)
		if problem then
			session.warned = true
			warn(`SafeData {self.name}: {player.Name}'s {problem}. That part may not save.`)
		end
	end

	local key = self:_key(player)
	local saved, lost = false, false
	local delaySeconds = 1
	for attempt = 1, 4 do
		local ok, err = pcall(function()
			self.dataStore:UpdateAsync(key, function(stored: unknown)
				local profile = SafeData.write(stored, session.data, jobId, os.time(), release)
				lost = profile == nil
				if profile then
					return profile, { player.UserId }
				end
				return nil
			end)
		end)
		if ok then
			saved = not lost
			break
		end
		warn(`SafeData {self.name}: saving {key} failed (try {attempt}): {err}`)
		if attempt < 4 then
			task.wait(delaySeconds)
			delaySeconds *= 2
		end
	end
	session.saving = false

	if lost then
		-- Another server holds this player's data now; saving here would
		-- overwrite it.
		session.released = true
		self.sessions[player] = nil
		warn(`SafeData {self.name}: {key} is held by another server; stopped saving it here.`)
		if player.Parent ~= nil then
			player:Kick("Your data was opened in another server. Please rejoin.")
		end
	elseif release then
		session.released = true
		self.sessions[player] = nil
	end
	return saved
end

function Store._saveAll(self: Store)
	local players = {}
	for player in self.sessions do
		table.insert(players, player)
	end
	local pending = #players
	for _, player in players do
		task.spawn(function()
			self:_save(player, true)
			pending -= 1
		end)
	end
	local limit = if RunService:IsStudio() then 3 else 25
	local started = os.clock()
	while pending > 0 and os.clock() - started < limit do
		task.wait(0.1)
	end
end

return SafeData
