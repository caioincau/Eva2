// Packing the Mac app signs it, and the signer looks into every file of the app at the same time. With more
// files in the app than macOS lets one process hold open (10,240), it stops with "EMFILE: too many open files":
// the first game's app, of some 12,000 files, did. This one has about 5,300, and is packed the same way so that
// it goes on being packed when it has more. graceful-fs makes an open that finds no room wait its turn.
// build:mac loads this before electron-builder.
require('graceful-fs').gracefulify(require('fs'));
