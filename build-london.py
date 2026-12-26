"""Create HomeTime's West/Central London afternoon bus pilot from DfT BODS GTFS.
Usage: python build-london.py london-gtfs.zip 20270112
Only contiguous in-region, scheduled bus legs are retained; no invented timetable.
"""
import csv, io, zipfile, sys, json, datetime, hashlib
from pathlib import Path
archive, date = sys.argv[1:3]
bounds=(51.435, 51.555, -0.315, -0.105)
start,end=13*3600,24*3600
z=zipfile.ZipFile(archive)
def rows(name):
    return csv.DictReader(io.TextIOWrapper(z.open(name), encoding='utf-8-sig',newline=''))
def sec(s):
    h,m,s=map(int,s.split(':')); return h*3600+m*60+s
weekday=datetime.datetime.strptime(date,'%Y%m%d').strftime('%A').lower()
active={r['service_id'] for r in rows('calendar.txt') if r['start_date']<=date<=r['end_date'] and r[weekday]=='1'}
for r in rows('calendar_dates.txt'):
    if r['date']==date:
        if r['exception_type']=='1':active.add(r['service_id'])
        elif r['exception_type']=='2':active.discard(r['service_id'])
a,b,c,d=bounds
stops={r['stop_id']:[r['stop_name'],float(r['stop_lat']),float(r['stop_lon'])] for r in rows('stops.txt') if a<=float(r['stop_lat'])<=b and c<=float(r['stop_lon'])<=d}
route={r['route_id']:r['route_short_name'] or r['route_long_name'] for r in rows('routes.txt') if r['route_type']=='3'}
trips={r['trip_id'].encode():r['route_id'] for r in rows('trips.txt') if r['service_id'] in active and r['route_id'] in route}
print('Active bus trips',len(trips),'regional stops',len(stops),flush=True)
stop_bytes={s.encode():s for s in stops}
out_stops=[]; stop_idx={}; routes=[]; route_idx={}; patterns=[]; pattern_idx={}; packed=[]; kept_ids=set(); seg_count=0; connections=0

def flush(tid, rows):
    global seg_count,connections
    if tid not in trips or len(rows)<2: return
    rows.sort(key=lambda x:x[0]); group=[]
    def emit(group):
        global seg_count,connections
        if len(group)<2: return
        rid=trips[tid]; label=route[rid]
        ri=route_idx.setdefault(label,len(routes));
        if ri==len(routes): routes.append(label)
        ids=[]; flags=''
        for _,sid,arr,dep,flag in group:
            i=stop_idx.setdefault(sid,len(out_stops))
            if i==len(out_stops): out_stops.append(stops[sid])
            ids.append(i); flags+=str(flag)
        key=(ri,tuple(ids),flags)
        if key not in pattern_idx:
            pattern_idx[key]=len(patterns); patterns.append([ri,ids,flags if '1' in flags or '2' in flags or '3' in flags else ''])
        item=[pattern_idx[key]]; last=0
        for _,_,arr,dep,_ in group:
            item.append(arr-last if arr==dep else [arr-last,dep-arr]); last=dep
        packed.append(item); kept_ids.add(tid); seg_count+=1; connections+=len(group)-1
    prev=None
    for row in rows:
        seq,sid,arr,dep,flag=row
        # Never connect across any omitted stop, nonmonotonic time or area boundary.
        if sid is None or arr is None or dep<arr or (prev is not None and (seq<=prev[0] or arr<prev[3])):
            emit(group); group=[]; prev=None
            if sid is None or arr is None or dep<arr: continue
        group.append(row); prev=row
    emit(group)

# Source groups records by trip id. Keep every active trip's order, including omitted records.
last=None; group=[]; seen=set(); noncontiguous=0
with z.open('stop_times.txt') as f:
    next(f)
    for line in f:
        tid=line.split(b',',1)[0]
        if tid!=last:
            if last in trips:
                flush(last,group)
                if last in seen: noncontiguous+=1
                seen.add(last)
            last=tid; group=[]
        if tid not in trips: continue
        parts=line.split(b',',5)
        sid=stop_bytes.get(parts[3]); seq=int(parts[4]);
        if sid is None: group.append((seq,None,None,None,0)); continue
        try: arr=sec(parts[1].decode()); dep=sec(parts[2].decode())
        except ValueError: group.append((seq,None,None,None,0)); continue
        if arr<start or dep>end: group.append((seq,None,None,None,0)); continue
        record=next(csv.reader([line.decode('utf-8')]))
        flag=(1 if record[6]=='1' else 0)+(2 if record[7]=='1' else 0)
        group.append((seq,sid,arr,dep,flag))
    if last in trips: flush(last,group)
if noncontiguous: raise RuntimeError(f'Feed stop_times not grouped: {noncontiguous}')
assert packed and connections>1000
p={'agency':'London bus pilot · DfT BODS','date':date,'routes':routes,'stops':out_stops,'patterns':patterns,'trips':packed}
meta={'source':'https://data.bus-data.dft.gov.uk/timetable/download/gtfs-file/london/','feed_info':next(rows('feed_info.txt')),'sha256':hashlib.file_digest(open(archive,'rb'),'sha256').hexdigest(),'date':date,'bounds':bounds,'time_range':'13:00–24:00 local time','mode':'bus (GTFS route_type=3)','routes':len(routes),'stops':len(out_stops),'source_trips':len(kept_ids),'trip_segments':seg_count,'connections':connections,'license':'UK Open Government Licence; Department for Transport Bus Open Data Service and contributing operators'}
root=Path(__file__).resolve().parent
(root/'london.js').write_text('/* Real scheduled bus data: DfT BODS London regional GTFS. See README for coverage and attribution. */\nself.LONDON = '+json.dumps(p,separators=(',',':'),ensure_ascii=False)+';\nself.LONDON_META = '+json.dumps(meta,separators=(',',':'),ensure_ascii=False)+';\n')
print(json.dumps(meta,indent=2))
