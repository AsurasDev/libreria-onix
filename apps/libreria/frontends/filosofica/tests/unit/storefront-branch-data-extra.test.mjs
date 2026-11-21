// Execute the shared storefront contracts against Filosófica's own source tree.
// Both suites resolve production modules through process.cwd(), so these imports
// retain the Filosófica loader and do not exercise another storefront's build.
import './../../../literaria/tests/unit/interest-button-branches.test.mjs'
import './../../../literaria/tests/unit/medusa-error-branches.test.mjs'
import './../../../literaria/tests/unit/origin-tag-branches.test.mjs'
import './../../../literaria/tests/unit/products-branches.test.mjs'
import './../../../literaria/tests/unit/search-overlay-branches.test.mjs'
import './../../../literaria/tests/unit/small-ui-branches.test.mjs'
import './../../../literaria/tests/unit/wishlist.test.mjs'
import './../../../segundazo/tests/unit/branch-data-extra.test.mjs'
import './../../../segundazo/tests/unit/branch-boundaries-extra.test.mjs'
import './../../../segundazo/tests/unit/payment-branches-extra.test.mjs'
import './../../../segundazo/tests/unit/product-page-branches.test.mjs'
import './../../../segundazo/tests/unit/ui-interop-branches.test.mjs'
import './../../../segundazo/tests/unit/wishlist.test.mjs'
