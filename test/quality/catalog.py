"""Real source setup helpers; destination behavior is asserted by the tests."""
from urllib.parse import urlencode


def clone_bibliography(directus,source,target,isbn,title):
    source_fields=directus.json('/items/books/'+source,params={'fields':'subtitle,product_form,publishing_status,page_count'})['data']
    directus.json('/items/books/'+target,method='PATCH',json={**source_fields,
        'title':title,'isbn13':isbn,'active':True,'catalog_status':'published',
        'product_form':'BA','product_form_description':'Libro impreso','publishing_status':'04','page_count':123,
    })
    def rows(collection,field,value):return directus.json('/items/'+collection,params={f'filter[{field}][_eq]':value,'limit':100})['data']
    def clone(collection,row,changes):
        # O2M aliases (prices/territories) would reparent the source rows if posted.
        data={k:v for k,v in row.items() if k not in {'id','date_created','date_updated','user_created','user_updated'} and not isinstance(v,(list,dict))}
        return directus.json('/items/'+collection,method='POST',json={**data,**changes})['data']
    for collection in ['book_contributors','book_organizations','book_values','book_subjects','text_contents','supporting_resources']:
        for row in rows(collection,'book_id',source):clone(collection,row,{'book_id':target})
    for supply in rows('book_supplies','book_id',source):
        created=clone('book_supplies',supply,{'book_id':target})
        for price in rows('prices','book_supply_id',supply['id']):
            p=clone('prices',price,{'book_supply_id':created['id']})
            for territory in rows('price_territories','price_id',price['id']):clone('price_territories',territory,{'price_id':p['id']})


def synthetic_isbn(seed):
    prefix='979'+str(seed).zfill(9)[-9:]
    return prefix+str((10-sum(int(n)*(1 if i%2==0 else 3) for i,n in enumerate(prefix))%10)%10)
