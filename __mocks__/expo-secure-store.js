const items = new Map();

exports.getItemAsync = async (key) => items.get(key) ?? null;
exports.setItemAsync = async (key, value) => { items.set(key, value); };
exports.deleteItemAsync = async (key) => { items.delete(key); };
exports.WHEN_UNLOCKED_THIS_DEVICE_ONLY = 1;
