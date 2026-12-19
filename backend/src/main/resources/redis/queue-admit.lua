-- One turn of the pacer. KEYS: line, presence, active, last admission, admitted log, abandoned.
-- ARGV: opening time (ms), batch, interval (ms), max active, admission lifetime (ms),
-- grace period (ms), prefix of the admission keys.
local time = redis.call('TIME')
local now = time[1] * 1000 + math.floor(time[2] / 1000)

redis.call('ZREMRANGEBYSCORE', KEYS[3], '-inf', now)
redis.call('ZREMRANGEBYSCORE', KEYS[5], '-inf', now - 60000)

local gone = redis.call('ZRANGEBYSCORE', KEYS[2], '-inf', now - tonumber(ARGV[6]), 'LIMIT', 0, 1000)
for _, user in ipairs(gone) do
  redis.call('ZREM', KEYS[2], user)
  if redis.call('ZREM', KEYS[1], user) == 1 then
    redis.call('INCR', KEYS[6])
  end
end

if now < tonumber(ARGV[1]) then
  return 0
end
local last = redis.call('GET', KEYS[4])
if last and now - tonumber(last) < tonumber(ARGV[3]) then
  return 0
end
local free = tonumber(ARGV[4]) - redis.call('ZCARD', KEYS[3])
local wanted = math.min(tonumber(ARGV[2]), free)
if wanted <= 0 then
  return 0
end
local popped = redis.call('ZPOPMIN', KEYS[1], wanted)
local admitted = 0
local expires = now + tonumber(ARGV[5])
for index = 1, #popped, 2 do
  local user = popped[index]
  redis.call('ZADD', KEYS[3], expires, user)
  redis.call('SET', ARGV[7] .. user, string.format('%.0f', expires), 'PX', ARGV[5])
  redis.call('ZADD', KEYS[5], now, user)
  redis.call('ZREM', KEYS[2], user)
  admitted = admitted + 1
end
if admitted > 0 then
  redis.call('SET', KEYS[4], string.format('%.0f', now))
end
return admitted
