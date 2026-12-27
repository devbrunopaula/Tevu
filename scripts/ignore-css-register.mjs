import Module from 'node:module';
import { register } from 'node:module';

Module._extensions['.css'] = function attachEmptyCss(module) {
    module.exports = {};
};

register(new URL('./ignore-css-hooks.mjs', import.meta.url));
