--!strict
-- Kakusei library settings. This file is yours: Kakusei fills it in once and
-- never replaces it when it updates the rest of the library.

local Config = {
	-- Who can use the in-game admin commands (like ;kick). The game's owner
	-- always can, and so can anyone while you test in Studio.
	ownerUserId = 0,
	-- For group games: members at or above this rank in the group are admins.
	groupId = 0,
	groupMinRank = 254,
	-- More admins by user ID, like: [123456789] = true,
	admins = {} :: { [number]: boolean },

	-- What in-game commands start with.
	commandPrefix = ";",

	-- Show announcements sent from the Kakusei app in every live server.
	announcements = true,
	announcementSeconds = 8,
	-- Let the Kakusei app kick players from live servers.
	remoteKicks = true,
	-- Report each live server's players, frame rate and ping to the Kakusei app.
	serverStats = true,
	statsEverySeconds = 30,

	-- Offer "Smooth mode" to players whose frame rate stays low.
	lagHelp = true,
	-- Frames per second below which a player counts as lagging.
	lowFps = 30,
}

return Config
