#!/bin/sh
set -eu
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp /quality-plugin/package.json /quality-plugin/tsconfig.json "$work/"
cp -R /quality-plugin/src /quality-plugin/tests "$work/"
ln -s /server/node_modules "$work/node_modules"
cd "$work"
/server/node_modules/.bin/tsc -p tsconfig.json
node --test tests/unit/*.test.cjs
