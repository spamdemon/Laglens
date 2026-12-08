--!strict
-- Safe remotes for your own game code. Every argument is checked and every
-- player is rate limited before your function runs; anything else (wrong
-- types, NaN, huge numbers, spam) is dropped and counted.
--
--   local Guard = require(game.ServerScriptService.Server.Kakusei.RemoteGuard)
--
--   Guard.event("BuyItem", { Guard.string(1, 40), Guard.int(1, 99) }, function(player, itemId, amount)
--       -- itemId is text of 1-40 characters, amount a whole number from 1 to 99
--   end, { perSecond = 3, burst = 5 })
--
--   Guard.func("GetPrice", { Guard.oneOf("Sword", "Bow") }, function(player, item)
--       return Prices[item]
--   end)
--
-- Remotes are made in ReplicatedStorage.Remotes (change Guard.folderName).
-- Prices, damage, coins and anything else that matters must still come from
-- the server: these checks only make sure the request is well formed.

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

export type Check = (value: unknown) -> boolean
export type Limits = { perSecond: number?, burst: number? }

local Guard = {}

Guard.folderName = "Remotes"

-- ------------------------------------------------------------ checks

local function finite(v: number): boolean
	return v == v and v ~= math.huge and v ~= -math.huge
end

function Guard.string(minLength: number?, maxLength: number?): Check
	local lo, hi = minLength or 0, maxLength or 200
	return function(v: unknown): boolean
		if typeof(v) ~= "string" then
			return false
		end
		local n = utf8.len(v)
		return n ~= nil and n >= lo and n <= hi
	end
end

function Guard.number(min: number?, max: number?): Check
	local lo, hi = min or -math.huge, max or math.huge
	return function(v: unknown): boolean
		return typeof(v) == "number" and finite(v) and v >= lo and v <= hi
	end
end

function Guard.int(min: number?, max: number?): Check
	local isNumber = Guard.number(min, max)
	return function(v: unknown): boolean
		return isNumber(v) and math.floor(v :: number) == v
	end
end

function Guard.boolean(): Check
	return function(v: unknown): boolean
		return typeof(v) == "boolean"
	end
end

-- One of the given strings.
function Guard.oneOf(...: string): Check
	local allowed: { [string]: boolean } = {}
	for _, s in { ... } do
		allowed[s] = true
	end
	return function(v: unknown): boolean
		return typeof(v) == "string" and allowed[v] == true
	end
end

-- An instance of the given class that still exists in the game.
function Guard.instance(className: string): Check
	return function(v: unknown): boolean
		return typeof(v) == "Instance" and v:IsA(className) and v.Parent ~= nil
	end
end

-- A Vector3 with real numbers, at most `maxLength` studs long.
function Guard.vector3(maxLength: number?): Check
	local hi = maxLength or math.huge
	return function(v: unknown): boolean
		if typeof(v) ~= "Vector3" then
			return false
		end
		return finite(v.X) and finite(v.Y) and finite(v.Z) and v.Magnitude <= hi
	end
end

-- The value may also be left out.
function Guard.optional(check: Check): Check
	return function(v: unknown): boolean
		return v == nil or check(v)
	end
end

-- Whether a remote call's arguments pass. Extra arguments fail too.
function Guard.check(checks: { Check }, args: { unknown }, count: number): boolean
	if count > #checks then
		return false
	end
	for i, check in checks do
		if not check(args[i]) then
			return false
		end
	end
	return true
end

-- ------------------------------------------------------------ rate limits

type Bucket = { tokens: number, last: number }

local buckets: { [any]: { [string]: Bucket } } = {}
local dropped: { [string]: number } = {}

-- Token bucket: `burst` calls at once, then `perSecond` on average.
function Guard.allow(player: any, key: string, perSecond: number, burst: number, now: number?): boolean
	local t = now or os.clock()
	local mine = buckets[player]
	if not mine then
		mine = {}
		buckets[player] = mine
	end
	local b = mine[key]
	if not b then
		b = { tokens = burst, last = t }
		mine[key] = b
	end
	b.tokens = math.min(burst, b.tokens + (t - b.last) * perSecond)
	b.last = t
	if b.tokens < 1 then
		return false
	end
	b.tokens -= 1
	return true
end

local function drop(name: string)
	dropped[name] = (dropped[name] or 0) + 1
end

-- How many calls were dropped, by remote name.
function Guard.dropped(): { [string]: number }
	return table.clone(dropped)
end

function Guard.forget(player: any)
	buckets[player] = nil
end

Players.PlayerRemoving:Connect(function(player)
	Guard.forget(player)
end)

-- ------------------------------------------------------------ remotes

local function folder(): Instance
	local existing = ReplicatedStorage:FindFirstChild(Guard.folderName)
	if existing then
		return existing
	end
	local f = Instance.new("Folder")
	f.Name = Guard.folderName
	f.Parent = ReplicatedStorage
	return f
end

local function remote(name: string, className: string): Instance
	local parent = folder()
	local existing = parent:FindFirstChild(name)
	if existing then
		assert(existing:IsA(className), `{Guard.folderName}.{name} already exists and isn't a {className}`)
		return existing
	end
	local r = Instance.new(className)
	r.Name = name
	r.Parent = parent
	return r
end

-- Listens on an existing RemoteEvent with checks and a rate limit.
function Guard.listen(event: RemoteEvent, checks: { Check }, handler: (Player, ...any) -> (), limits: Limits?)
	local name = event.Name
	local perSecond = (limits and limits.perSecond) or 5
	local burst = (limits and limits.burst) or 10
	event.OnServerEvent:Connect(function(player: Player, ...: unknown)
		if not Guard.allow(player, name, perSecond, burst) then
			drop(name)
			return
		end
		if not Guard.check(checks, { ... }, select("#", ...)) then
			drop(name)
			return
		end
		handler(player, ...)
	end)
end

-- Makes (or finds) a RemoteEvent and listens on it safely.
function Guard.event(name: string, checks: { Check }, handler: (Player, ...any) -> (), limits: Limits?): RemoteEvent
	local event = remote(name, "RemoteEvent") :: RemoteEvent
	Guard.listen(event, checks, handler, limits)
	return event
end

-- Makes (or finds) a RemoteFunction. Dropped calls return nothing.
function Guard.func(name: string, checks: { Check }, handler: (Player, ...any) -> ...any, limits: Limits?): RemoteFunction
	local fn = remote(name, "RemoteFunction") :: RemoteFunction
	local perSecond = (limits and limits.perSecond) or 5
	local burst = (limits and limits.burst) or 10
	fn.OnServerInvoke = function(player: Player, ...: unknown)
		if not Guard.allow(player, name, perSecond, burst) then
			drop(name)
			return nil
		end
		if not Guard.check(checks, { ... }, select("#", ...)) then
			drop(name)
			return nil
		end
		return handler(player, ...)
	end
	return fn
end

return Guard
