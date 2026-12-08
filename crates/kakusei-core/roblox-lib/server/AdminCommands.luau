--!strict
-- In-game admin commands, typed in chat by admins (see Config and Admins):
--
--   ;help                         list the commands
--   ;kick <player> [reason]       remove a player from the game
--   ;ban <player> <days|perm> [reason]
--                                 ban from every server (Roblox's own bans,
--                                 so they also show in the Kakusei app)
--   ;unban <name or user ID>
--   ;announce <message>           banner in every server
--   ;to <player>  ;bring <player>  ;respawn <player>
--   ;stats                        this server's players, frame rate and ping
--
-- <player> is the start of a name or display name, "me", or "all" (to,
-- bring and respawn only). Everything is checked on the server.

local Players = game:GetService("Players")
local TextService = game:GetService("TextService")

local Admins = require(script.Parent.Admins)
local Config = require(script.Parent.Config)
local Link = require(script.Parent.Link)
local Remotes = require(script.Parent.Remotes)

local AdminCommands = {}

export type Command = { name: string, args: { string }, rest: (number) -> string }

-- Splits "<prefix>name a b c" into its parts, or nil if it isn't a command.
function AdminCommands.parse(message: string, prefix: string): Command?
	if #message > 300 or string.sub(message, 1, #prefix) ~= prefix then
		return nil
	end
	local body = string.sub(message, #prefix + 1)
	local words: { string } = {}
	for word in string.gmatch(body, "%S+") do
		table.insert(words, word)
	end
	if #words == 0 then
		return nil
	end
	local name = string.lower(table.remove(words, 1) :: string)
	return {
		name = name,
		args = words,
		-- Everything from the nth argument on, as typed.
		rest = function(n: number): string
			return table.concat(words, " ", n)
		end,
	}
end

export type Who = { name: string, displayName: string }

-- Indexes into `list` whose name or display name starts with `query`.
-- An exact name match wins over partial ones.
function AdminCommands.match(list: { Who }, query: string): { number }
	local q = string.lower(query)
	local exact, partial = {}, {}
	for i, p in list do
		local name, display = string.lower(p.name), string.lower(p.displayName)
		if name == q then
			table.insert(exact, i)
		elseif string.sub(name, 1, #q) == q or string.sub(display, 1, #q) == q then
			table.insert(partial, i)
		end
	end
	return if #exact > 0 then exact else partial
end

-- "3" → 3 days in seconds, "perm" → -1 (Roblox's "forever"), else nil.
function AdminCommands.banDuration(text: string?): number?
	if text == nil then
		return nil
	end
	local t = string.lower(text)
	if t == "perm" or t == "permanent" or t == "forever" then
		return -1
	end
	local days = tonumber(t)
	if days == nil or days ~= days or days <= 0 or days > 3650 then
		return nil
	end
	return math.floor(days * 86400)
end

local function notify(player: Player, text: string)
	Remotes.Notice:FireClient(player, text)
end

-- Filters text a player typed before others see it (Roblox requires this).
local function filtered(text: string, fromUserId: number): string?
	local ok, result = pcall(function()
		local r = TextService:FilterStringAsync(text, fromUserId, Enum.TextFilterContext.PublicChat)
		return r:GetNonChatStringForBroadcastAsync()
	end)
	return if ok and typeof(result) == "string" then result else nil
end

local function one(speaker: Player, query: string?): Player?
	if query == nil or query == "" then
		notify(speaker, "Say which player.")
		return nil
	end
	if string.lower(query) == "me" then
		return speaker
	end
	local players = Players:GetPlayers()
	local names: { Who } = {}
	for i, p in players do
		names[i] = { name = p.Name, displayName = p.DisplayName }
	end
	local found = AdminCommands.match(names, query)
	if #found == 0 then
		notify(speaker, `No player here matches "{query}".`)
		return nil
	end
	if #found > 1 then
		notify(speaker, `{#found} players match "{query}"; type more of the name.`)
		return nil
	end
	return players[found[1]]
end

local function many(speaker: Player, query: string?): { Player }
	if query and string.lower(query) == "all" then
		return Players:GetPlayers()
	end
	local p = one(speaker, query)
	return if p then { p } else {}
end

local function rootOf(player: Player): BasePart?
	local character = player.Character
	local root = character and character:FindFirstChild("HumanoidRootPart")
	return if root and root:IsA("BasePart") then root else nil
end

local function userIdFor(text: string): number?
	local asNumber = tonumber(text)
	if asNumber and asNumber > 0 and math.floor(asNumber) == asNumber then
		return asNumber
	end
	if not string.match(text, "^[%w_]+$") then
		return nil
	end
	local ok, id = pcall(function()
		return Players:GetUserIdFromNameAsync(text)
	end)
	return if ok and typeof(id) == "number" then id else nil
end

local handlers: { [string]: (Player, Command) -> () } = {}

handlers.help = function(speaker)
	local p = Config.commandPrefix
	notify(
		speaker,
		`{p}kick player [reason] · {p}ban player days|perm [reason] · {p}unban name · {p}announce text · `
			.. `{p}to player · {p}bring player · {p}respawn player · {p}stats`
	)
end

handlers.kick = function(speaker, cmd)
	local target = one(speaker, cmd.args[1])
	if not target then
		return
	end
	local reason = cmd.rest(2)
	local shown = if reason ~= "" then filtered(reason, speaker.UserId) else nil
	target:Kick(shown or "You were removed from this game by an admin.")
	notify(speaker, `Kicked {target.Name}.`)
end

handlers.ban = function(speaker, cmd)
	local target = one(speaker, cmd.args[1])
	if not target then
		return
	end
	if target == speaker then
		notify(speaker, "You can't ban yourself.")
		return
	end
	local duration = AdminCommands.banDuration(cmd.args[2])
	if not duration then
		notify(speaker, `Say how long: {Config.commandPrefix}ban {target.Name} 3 (days) or perm.`)
		return
	end
	local reason = cmd.rest(3)
	local shown = (if reason ~= "" then filtered(reason, speaker.UserId) else nil) or "Banned by an admin."
	local ok, err = pcall(function()
		Players:BanAsync({
			UserIds = { target.UserId },
			ApplyToUniverse = true,
			Duration = duration,
			DisplayReason = string.sub(shown, 1, 400),
			PrivateReason = `Banned in game by @{speaker.Name}`,
			ExcludeAltAccounts = false,
		})
	end)
	if ok then
		notify(speaker, `Banned {target.Name} {if duration < 0 then "for good" else `for {duration // 86400} day(s)`}.`)
	else
		notify(speaker, `Couldn't ban {target.Name}: {err}`)
	end
end

handlers.unban = function(speaker, cmd)
	local who = cmd.args[1]
	if not who then
		notify(speaker, "Say who: a user name or user ID.")
		return
	end
	local id = userIdFor(who)
	if not id then
		notify(speaker, `Couldn't find a Roblox user called "{who}".`)
		return
	end
	local ok, err = pcall(function()
		Players:UnbanAsync({ UserIds = { id }, ApplyToUniverse = true })
	end)
	notify(speaker, if ok then `Unbanned {who}.` else `Couldn't unban {who}: {err}`)
end

handlers.announce = function(speaker, cmd)
	local text = cmd.rest(1)
	if text == "" then
		notify(speaker, "Write the message after the command.")
		return
	end
	local clean = filtered(string.sub(text, 1, 200), speaker.UserId)
	if not clean then
		notify(speaker, "Roblox's text filter isn't answering; try again in a moment.")
		return
	end
	Link.announceEverywhere(clean, speaker.DisplayName)
end

handlers.to = function(speaker, cmd)
	local target = one(speaker, cmd.args[1])
	local from, to = rootOf(speaker), target and rootOf(target)
	if from and to then
		from.CFrame = to.CFrame * CFrame.new(0, 0, 3)
	end
end

handlers.bring = function(speaker, cmd)
	local to = rootOf(speaker)
	if not to then
		return
	end
	for i, target in many(speaker, cmd.args[1]) do
		local root = rootOf(target)
		if root and target ~= speaker then
			root.CFrame = to.CFrame * CFrame.new((i % 5) * 3 - 6, 0, -4)
		end
	end
end

handlers.respawn = function(speaker, cmd)
	for _, target in many(speaker, cmd.args[1]) do
		target:LoadCharacter()
	end
end

handlers.stats = function(speaker)
	local pings = {}
	for _, p in Players:GetPlayers() do
		local ok, ping = pcall(function()
			return p:GetNetworkPing()
		end)
		if ok and typeof(ping) == "number" then
			table.insert(pings, ping * 1000)
		end
	end
	local sum = 0
	for _, v in pings do
		sum += v
	end
	local avg = if #pings > 0 then math.floor(sum / #pings) else 0
	local fps = math.floor(workspace:GetRealPhysicsFPS())
	notify(speaker, `{#Players:GetPlayers()}/{Players.MaxPlayers} players · server {fps} FPS · average ping {avg} ms`)
end

function AdminCommands.run(speaker: Player, message: string)
	local cmd = AdminCommands.parse(message, Config.commandPrefix)
	if not cmd then
		return
	end
	local handler = handlers[cmd.name]
	if not handler then
		return -- not one of ours; leave it alone
	end
	if not Admins.isAdmin(speaker) then
		return
	end
	local ok, err = pcall(handler, speaker, cmd)
	if not ok then
		warn(`Kakusei: {Config.commandPrefix}{cmd.name} failed: {err}`)
		notify(speaker, "That command failed; see the server output.")
	end
end

function AdminCommands.start()
	local function watch(player: Player)
		player.Chatted:Connect(function(message)
			AdminCommands.run(player, message)
		end)
	end
	Players.PlayerAdded:Connect(watch)
	for _, player in Players:GetPlayers() do
		watch(player)
	end
end

return AdminCommands
