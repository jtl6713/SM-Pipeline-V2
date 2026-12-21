"""Exact, read-only preflight for the owner-authorized #4909 storage deletion."""
import json, os, urllib.parse, urllib.request

REQUEST = '2c6354c9-20d5-4923-bf17-46b6000fa722'
CONTENT = 'ade346b3-3ecd-40ce-8383-58bca3049836'
IDEA = '9bbe1b73-ac67-4c33-83ab-a029166bae5b'
KEY = 'studio/master-assets/rec2Gnk1EiGSfrcQY/38e10757ebf44c93a1-43387C10-A64E-4C1B-9464-5FA4DF67B1EE.mov'

def validate(requests, destinations, contents, outputs, idea_requests):
    if len(requests) != 1: raise ValueError('request_count')
    request = requests[0]
    assets = request.get('master_assets') or []
    if (request.get('id') != REQUEST or request.get('airtable_record_id') != 'rec2Gnk1EiGSfrcQY'
        or request.get('request_status') != 'Cancelled' or request.get('idea_candidate_id') != IDEA
        or request.get('promoted_content_item_id') is not None or len(assets) != 1
        or assets[0].get('r2_key') != KEY or assets[0].get('size_bytes') != 44255186):
        raise ValueError('request_identity')
    if len(destinations) != 6 or any(x.get('platform_output_id') is not None for x in destinations):
        raise ValueError('destination_links')
    if len(contents) != 1 or contents[0].get('id') != CONTENT or outputs:
        raise ValueError('content_links')
    if len(idea_requests) != 1 or idea_requests[0].get('id') != REQUEST:
        raise ValueError('idea_shared')

def main():
    url = os.environ['SUPABASE_URL'].rstrip('/')
    if url != 'https://vkwvscgisqsbuwagdvtb.supabase.co': raise ValueError('project_mismatch')
    key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
    def get(table, **params):
        path = url + '/rest/v1/' + table + '?' + urllib.parse.urlencode(params)
        req = urllib.request.Request(path, headers={'apikey':key, 'Authorization':'Bearer '+key})
        with urllib.request.urlopen(req, timeout=20) as resp: return json.load(resp)
    validate(get('production_requests',select='id,airtable_record_id,request_status,idea_candidate_id,promoted_content_item_id,master_assets',id='eq.'+REQUEST),
      get('production_request_outputs',select='id,platform_output_id',production_request_id='eq.'+REQUEST),
      get('content_items',select='id',production_request_id='eq.'+REQUEST),
      get('platform_outputs',select='id',content_item_id='eq.'+CONTENT),
      get('production_requests',select='id',idea_candidate_id='eq.'+IDEA))
    print('Exact cancelled request and unlinked outputs verified')

if __name__ == '__main__': main()
