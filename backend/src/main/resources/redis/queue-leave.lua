-- Leaves the line or gives the admission back. KEYS: line, presence, active, admission, abandoned.
-- ARGV: user, "1" to count it as abandonment.
if redis.call('ZREM', KEYS[1], ARGV[1]) == 1 and ARGV[2] == '1' then
  redis.call('INCR', KEYS[5])
end
redis.call('ZREM', KEYS[2], ARGV[1])
redis.call('ZREM', KEYS[3], ARGV[1])
redis.call('DEL', KEYS[4])
return 1
