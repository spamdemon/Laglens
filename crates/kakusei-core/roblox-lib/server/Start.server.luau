--!strict
-- Starts the Kakusei library on the server. Turn parts on and off in Config.

local AdminCommands = require(script.Parent.AdminCommands)
local Config = require(script.Parent.Config)
local Guard = require(script.Parent.RemoteGuard)
local Link = require(script.Parent.Link)
local Remotes = require(script.Parent.Remotes)
local ServerStats = require(script.Parent.ServerStats)

Link.start()
AdminCommands.start()

if Config.serverStats then
	ServerStats.start()
	-- Each player's average frame rate, sent about every 30 seconds.
	Guard.listen(Remotes.Perf, { Guard.number(0, 1000) }, function(player, fps)
		ServerStats.reportClient(player, fps)
	end, { perSecond = 0.1, burst = 3 })
end
