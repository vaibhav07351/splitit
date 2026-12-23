// babel-preset-expo already adds the Reanimated 4 worklets plugin: do not add it again.
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
  };
};
