--!strict
-- Who counts as an admin. Decided on the server only; the client is never
-- asked or told.

local Players = game:GetService("Players")
local RunService = game:GetService("RunService")

local Config = require(script.Parent.Config)

local Admins = {}

local rankCache: { [Player]: number } = {}

local function groupRank(player: Player, groupId: number): number
	local cached = rankCache[player]
	if cached then
		return cached
	end
	local ok, rank = pcall(function()
		return player:GetRankInGroup(groupId)
	end)
	if ok and typeof(rank) == "number" then
		rankCache[player] = rank
		return rank
	end
	return 0
end

export type Facts = {
	userId: number,
	studio: boolean,
	ownerUserId: number,
	admins: { [number]: boolean },
	creatorIsUser: boolean,
	creatorId: number,
	groupId: number,
	groupMinRank: number,
	rank: () -> number,
}

-- The rule itself, without Roblox calls (so it can be tested).
function Admins.decide(f: Facts): boolean
	if f.studio then
		return true
	end
	if f.userId <= 0 then
		return false
	end
	if f.admins[f.userId] == true then
		return true
	end
	if f.ownerUserId > 0 and f.userId == f.ownerUserId then
		return true
	end
	if f.creatorIsUser and f.userId == f.creatorId then
		return true
	end
	if f.groupId > 0 and f.rank() >= f.groupMinRank then
		return true
	end
	-- Group game with no group set in Config: the group's owner (rank 255).
	-- `rank` asks about the group that owns the game in that case.
	if not f.creatorIsUser and f.creatorId > 0 and f.groupId == 0 and f.rank() >= 255 then
		return true
	end
	return false
end

function Admins.isAdmin(player: Player): boolean
	local creatorIsUser = game.CreatorType == Enum.CreatorType.User
	local groupId = Config.groupId
	return Admins.decide({
		userId = player.UserId,
		studio = RunService:IsStudio(),
		ownerUserId = Config.ownerUserId,
		admins = Config.admins,
		creatorIsUser = creatorIsUser,
		creatorId = game.CreatorId,
		groupId = groupId,
		groupMinRank = Config.groupMinRank,
		rank = function()
			local id = if groupId > 0 then groupId elseif not creatorIsUser then game.CreatorId else 0
			return if id > 0 then groupRank(player, id) else 0
		end,
	})
end

Players.PlayerRemoving:Connect(function(player)
	rankCache[player] = nil
end)

return Admins
