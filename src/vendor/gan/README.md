GAN Bluetooth protocol files, copied from
https://github.com/poliva/smartcube-web-bluetooth (commit 2077416, MIT, see LICENSE.txt).

Only one thing changed: the keys for first generation cubes are removed from
`gan-cube-definitions.ts`, because the app does not support these cubes.

That repository is a maintained fork of `gan-web-bluetooth`. It is used here instead of the npm
package because it also decodes packets that carry two turns at once, which a GAN i4 sends for
slice moves.
