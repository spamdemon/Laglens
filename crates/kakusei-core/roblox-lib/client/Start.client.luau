--!strict
-- Starts the Kakusei library for each player: announcements and Smooth mode.

local Announcement = require(script.Parent.Announcement)
local PerfTips = require(script.Parent.PerfTips)

task.spawn(Announcement.start)
task.spawn(PerfTips.start)
