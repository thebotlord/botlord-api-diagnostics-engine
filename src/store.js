const LIMITS = Object.freeze({ requests: 80, events: 160, messages: 80, keys: 80 });

function boundedPush(list, value, capacity) {
  list.push(value);
  if (list.length > capacity) {
    list.shift();
  }
  return value;
}

module.exports = { LIMITS, boundedPush };
