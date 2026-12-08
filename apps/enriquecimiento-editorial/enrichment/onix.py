import html
from .anagrama import safe_url,canonical_video_url
from .asteroide import safe_url as asteroide_url
from .periferica import safe_url as periferica_url
from .acantilado import safe_url as acantilado_url
from .impedimenta import safe_url as impedimenta_url
from .seix_catalogue import safe_url as seix_barral_url
from .trotta import safe_url as trotta_url
from .abada import safe_url as abada_url
from datetime import date

def eq(**values):return {k:{'_eq':v} for k,v in values.items()}

def write_onix(api,data):
    isbn=data['isbn13']
    provider=data.get('publisher_key','anagrama')
    publisher=data.get('publisher') or 'Editorial Anagrama'
    website=data.get('publisher_website') or 'https://www.anagrama-ed.es/'
    validate_url={'anagrama':safe_url,'asteroide':asteroide_url,'periferica':periferica_url,'acantilado':acantilado_url,'impedimenta':impedimenta_url,'seix_barral':seix_barral_url,'trotta':trotta_url,'abada':abada_url}[provider]
    scheme='Anagrama' if provider=='anagrama' else publisher
    book=api.ensure('books',eq(isbn13=isbn),{'identity_key':'publisher:'+provider+':'+isbn,'record_reference':isbn,'isbn13':isbn,'title':data['title'],'catalog_status':'draft','active':False},isbn)
    bid=book['id']
    # Fill only missing scalar metadata. Never change publishing state or prices.
    patch={k:data[k] for k in ['title','subtitle','product_form','page_count'] if data.get(k) is not None and not book.get(k)}
    if patch:api.patch('books',bid,patch)
    def child(collection,values,identity):
        return api.ensure(collection,eq(book_id=bid,**identity),{'book_id':bid,**values},bid+':'+str(sorted(identity.items())))
    child('book_identifiers',{'identifier_type':'15','identifier_value':isbn,'is_primary':True},{'identifier_type':'15','identifier_value':isbn})
    if data.get('publisher_code'):child('book_identifiers',{'identifier_type':'01','scheme_name':scheme,'identifier_value':data['publisher_code']},{'identifier_type':'01','scheme_name':scheme})
    org=api.ensure('organizations',eq(name=publisher),{'name':publisher,'website':website},provider)
    if data.get('publisher_logo_url') and not org.get('logo_file') and hasattr(api,'import_logo'):
        file=api.import_logo(data['publisher_logo_url'],org['name'])
        api.patch('organizations',org['id'],{'logo_file':file['id']})
    child('book_organizations',{'organization_id':org['id'],'publishing_role':'01'},{'organization_id':org['id'],'publishing_role':'01'})
    for role,people in [('A01',data.get('authors',[])),('B06',data.get('translators',[]))]:
        for i,person in enumerate(people):
            contributor=api.ensure('contributors',eq(display_name=person['name'],contributor_type='person'),{'display_name':person['name'],'contributor_type':'person'},person.get('url') or person['name'])
            relation=child('book_contributors',{'contributor_id':contributor['id'],'role_code':role,'sequence_number':i+1,'is_primary':role=='A01' and i==0},{'contributor_id':contributor['id'],'role_code':role})
            if person.get('biography') and not relation.get('biography'):
                api.patch('book_contributors',relation['id'],{'biography':person['biography']})
            if person.get('portrait_url') and not contributor.get('image_file') and hasattr(api,'import_portrait'):
                file=api.import_portrait(person['portrait_url'],person['name'],person['source_url'],person.get('portrait_credit'))
                api.patch('contributors',contributor['id'],{'image_file':file['id']})
    if data.get('synopsis'):
        content=''.join('<p>'+html.escape(p)+'</p>' for p in data['synopsis'].splitlines() if p.strip())
        child('text_contents',{'text_type':'03','content_audience':'00','text_format':'05','content':content,'sequence_number':1},{'text_type':'03'})
    if data.get('publication_date'):
        normalized=date.fromisoformat(data['publication_date'][:10])
        child('book_values',{'value_group':'date','value_type':'01','value_text':normalized.strftime('%Y%m%d'),'normalized_date':normalized.isoformat()},{'value_group':'date','value_type':'01'})
    if data.get('page_count'):
        child('book_values',{'value_group':'extent','value_type':'11','value_number':int(data['page_count']),'value_unit':'03'},{'value_group':'extent','value_type':'11'})
    for name in data.get('collections',[]):
        series=api.ensure('series',eq(collection_title=name),{'collection_type':'10','collection_title':name},provider+':'+name)
        child('book_series',{'series_id':series['id']},{'series_id':series['id']})
    if data.get('cover_url'):
        resource=child('supporting_resources',{'content_type':'01','resource_mode':'03','content_audience':'00','resource_format':'02','file_format':'D502' if data['cover_url'].lower().endswith(('.jpg','.jpeg')) else None,'resource_url':data['cover_url'],'caption':'Portada · '+publisher},{'content_type':'01'})
        if hasattr(api,'import_cover') and not resource.get('file_id'):
            file=api.import_cover(validate_url(data['cover_url']),isbn)
            api.patch('supporting_resources',resource['id'],{'file_id':file['id']})
    write_videos(api,bid,data.get('videos',[]))
    return bid

def write_videos(api,book_id,videos):
    """Reuse ONIX resources and preserve curated content on extraction retries."""
    for video in videos:
        url=canonical_video_url(video.get('url'))
        if not url:continue
        content_type=video.get('content_type') if video.get('content_type') in {'11','12','13','26'} else '26'
        api.ensure('supporting_resources',eq(book_id=book_id,resource_mode='05',resource_url=url),
            {'book_id':book_id,'content_type':content_type,'resource_mode':'05','content_audience':'03',
             'resource_format':'01','resource_url':url,'caption':video.get('caption') or 'Video · Editorial Anagrama'},
            book_id+':video:'+url)
