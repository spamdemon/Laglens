--!strict
-- The remotes the Kakusei library uses. Only the server creates them, in
-- ReplicatedStorage.KakuseiRemotes. Settings the client needs (and nothing
-- secret) are copied onto that folder as attributes.

local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Config = require(script.Parent.Config)

local FOLDER_NAME = "KakuseiRemotes"

local function getFolder(): Folder
	local existing = ReplicatedStorage:FindFirstChild(FOLDER_NAME)
	if existing and existing:IsA("Folder") then
		return existing
	end
	local folder = Instance.new("Folder")
	folder.Name = FOLDER_NAME
	return folder
end

local folder = getFolder()

local function event(name: string): RemoteEvent
	local existing = folder:FindFirstChild(name)
	if existing and existing:IsA("RemoteEvent") then
		return existing
	end
	local remote = Instance.new("RemoteEvent")
	remote.Name = name
	remote.Parent = folder
	return remote
end

local Remotes = {
	folder = folder,
	-- Server → clients: a banner (text, from).
	Announce = event("Announce"),
	-- Server → one client: a short notice, like the result of a command.
	Notice = event("Notice"),
	-- Client → server: the player's average frame rate.
	Perf = event("Perf"),
}

folder:SetAttribute("LagHelp", Config.lagHelp)
folder:SetAttribute("LowFps", Config.lowFps)
folder:SetAttribute("AnnouncementSeconds", Config.announcementSeconds)
folder:SetAttribute("StatsEverySeconds", Config.statsEverySeconds)
-- Parent last, so clients see the folder complete.
folder.Parent = ReplicatedStorage

return Remotes
