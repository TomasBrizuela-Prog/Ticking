-- Joins the line once. KEYS: line, presence, sequence, admission.
-- ARGV: user, opening time (ms), random score used before opening, grace period (ms).
local time = redis.call('TIME')
local now = time[1] * 1000 + math.floor(time[2] / 1000)
local user = ARGV[1]
if redis.call('EXISTS', KEYS[4]) == 1 then
  return 0
end
local seen = redis.call('ZSCORE', KEYS[2], user)
if seen and now - tonumber(seen) > tonumber(ARGV[4]) then
  -- Away for too long: the place is lost even if nobody swept it yet.
  redis.call('ZREM', KEYS[1], user)
end
if not redis.call('ZSCORE', KEYS[1], user) then
  -- Before opening the order is a draw; after it, everyone goes behind the draw, as they arrive.
  local score = ARGV[3]
  if now >= tonumber(ARGV[2]) then
    score = 1 + redis.call('INCR', KEYS[3])
  end
  redis.call('ZADD', KEYS[1], score, user)
end
redis.call('ZADD', KEYS[2], now, user)
return 1
