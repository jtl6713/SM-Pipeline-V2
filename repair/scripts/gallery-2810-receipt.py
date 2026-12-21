import re, sys
pattern = re.compile(r'(?:^|\s)stuck_gallery_resume_accepted=true request=recnwvx7pnwTDO71P\s*$')
def accepted(lines):
    return sum(bool(pattern.search(line)) for line in lines) == 1
line = 'stuck_gallery_resume_accepted=true request=recnwvx7pnwTDO71P'
echo = 'Write-Output ("stuck_gallery_resume_accepted=true request=" + $item.request)'
assert not accepted([echo])
assert accepted([echo, line])
assert not accepted([line, line])
assert not accepted([line + 'X'])
assert not accepted(['stuck_gallery_resume_accepted=true request=other'])
if len(sys.argv) > 1:
    with open(sys.argv[1], encoding="utf-8") as log:
        if not accepted(log):
            raise SystemExit("Exact gallery acceptance unconfirmed; inspect the admitted job, do not replay")
