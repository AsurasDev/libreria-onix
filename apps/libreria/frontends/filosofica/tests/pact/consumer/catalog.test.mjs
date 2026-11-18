import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchCatalogBatch } from '../../../src/lib/data/catalog-client.mjs';
import { consumerPact, Matchers, Medusa } from '../../../../../../../test/pact/runtime.mjs';

const { like, eachLike, integer, fromProviderState } = Matchers;

test('filosofica: the real catalog client generates its Medusa contract', async () => {
  const pact = await consumerPact('filosofica', 'medusa-store');
  await pact
    .addInteraction()
    .given('a public catalog book', { store: 'filosofica' })
    .uponReceiving('an anonymous public catalog batch')
    .withRequest('GET', '/store/products', (builder) => {
      builder.headers({ 'x-publishable-api-key': fromProviderState('publishableKey', 'pk_pact_example') });
      builder.query({
        limit: '100',
        offset: '0',
        region_id: fromProviderState('regionId', 'reg_pact_example'),
        order: 'created_at',
        handle: fromProviderState('handle', '9780000000002'),
        fields: 'id,title,handle,metadata,variants.id,*variants.calculated_price',
      });
    })
    .willRespondWith(200, (builder) => {
      builder.jsonBody({
        products: eachLike({
          id: like('prod_example'),
          title: like('Public book'),
          handle: like('9780000000002'),
          metadata: { catalog_sync_status: 'ready' },
          variants: eachLike({
            id: like('variant_example'),
            calculated_price: { calculated_amount: integer(41000), currency_code: 'cop' },
          }),
        }),
        count: integer(1),
        offset: integer(0),
        limit: integer(100),
      });
    })
    .executeTest(async (server) => {
      const sdk = new Medusa({ baseUrl: server.url, publishableKey: 'pk_pact_example' });
      const result = await fetchCatalogBatch(sdk.client, {
        regionId: 'reg_pact_example', offset: 0,
        query: { handle: '9780000000002' },
        fields: 'id,title,handle,metadata,variants.id,*variants.calculated_price',
        headers: {},
      });
      assert.equal(result.count, 1);
      assert.equal(result.products[0].metadata.catalog_sync_status, 'ready');
      assert.equal(result.products[0].variants[0].calculated_price.currency_code, 'cop');
    });
});
