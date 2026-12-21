"""Parse Murray City Council minutes text into meetings and motions."""
import json, re, glob, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
MEMBERS = {
    'bell': 'Jeremy Bell', 'bohannon': 'Johnny Bohannon', 'bolin': 'Wesley Bolin', 'cherry': 'Linda Cherry',
    'darnall': 'Joe Darnall', 'higginson': 'Bonnie Higginson', 'hudspeth': 'Danny Hudspeth',
    'mccuiston': 'Monty McCuiston', 'roberts': 'John Mark Roberts', 'ross': 'Rose Ross', 'rouse': 'Alice Rouse',
    'strieter': 'Terry Strieter', 'miller': 'Dan Miller', 'seiber': 'Pat Seiber', 'young': 'Burton Young',
}
ALIAS = {k: k for k in MEMBERS}
ALIAS.update({'elder': 'ross', 'rose': 'ross', 'eder': 'ross', 'darnell': 'darnall', 'hudsepth': 'hudspeth'})
SURN = '|'.join(sorted(ALIAS, key=len, reverse=True))
NAME_RE = re.compile(r'(?:Mr\.|Ms\.|Mrs\.|Dr\.|Ms)?\s*(?:[A-Z][a-z]+ (?:Mark )?)?\b(' + SURN + r')\b', re.I)
MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December'
DATE_RE = re.compile(r'(' + MONTHS + r')\s+(\d{1,2}),\s*(20\d\d)')
MOVER_RE = re.compile(r'(?:Mr\.|Ms\.|Mrs\.|Dr\.)\s*(' + SURN + r')\s+(?:made a motion|moved|motioned|made the motion)', re.I)
SECOND_RE = re.compile(r'second(?:ed)?(?: by)?[;:,]?\s*(?:Mr\.|Ms\.|Mrs\.|Dr\.)\s*(' + SURN + r')', re.I)


def names(s):
    out = []
    for m in NAME_RE.finditer(s):
        k = ALIAS[m.group(1).lower()]
        if k not in out:
            out.append(k)
    return out


def month_num(m):
    return MONTHS.split('|').index(m) + 1


def clean(s):
    s = re.sub(r'^#+\s*', '', s.strip())
    s = re.sub(r'\s+', ' ', s)
    return s


def section(text, start, stops):
    i = text.find(start)
    if i < 0:
        return ''
    j = len(text)
    for st in stops:
        k = text.find(st, i + len(start))
        if 0 <= k < j:
            j = k
    return text[i + len(start):j]


def parse(path, fallback_date):
    raw = open(path).read()
    text = raw.replace('\r', '')
    head = text[:400]
    # Date: the "met ... on Weekday, Month D, YYYY" sentence is most reliable, then the title.
    title = DATE_RE.search(head[:160])
    met = re.search(r'met in[^.]*?(' + MONTHS + r')\s+(\d{1,2}),\s*(20\d\d)', text[:800])
    dm = title or met
    date = f'{dm.group(3)}-{month_num(dm.group(1)):02d}-{int(dm.group(2)):02d}' if dm else fallback_date
    kind = 'special' if re.search(r'special', head, re.I) else 'regular'
    present = names(section(text, 'Council Members Present', ['Council Members Absent', 'Staff Present', 'Council Member Absent', 'Absent:']))
    absent = names(section(text, 'Council Members Absent', ['Staff Present', 'Others Present', 'Mayor ']))
    if not absent:
        absent = names(section(text, 'Council Member Absent', ['Staff Present', 'Mayor ']))
    late = [ALIAS[m.group(1).lower()] for m in re.finditer(r'(' + SURN + r')\s*\((?:entered|arrived)', text, re.I)]
    paras = [clean(p) for p in re.split(r'\n\s*\n', text)]
    paras = [p for p in paras if p and p != '---' and not re.fullmatch(r'\|?\s*-+\s*\|?', p)]
    merged = []
    for p in paras:
        if merged and re.search(r'second(ed)?( by)?[;:,]?$', merged[-1], re.I):
            merged[-1] += ' ' + p
        else:
            merged.append(p)
    paras = merged
    motions, ctx = [], []
    i = 0
    while i < len(paras):
        p = paras[i]
        mv = MOVER_RE.search(p)
        if mv and 'second' in p.lower()[mv.start():] or (mv and i + 1 < len(paras) and 'second' in paras[i + 1].lower()[:60]):
            mover = ALIAS[mv.group(1).lower()]
            sec = SECOND_RE.search(p[mv.start():])
            seconder = ALIAS[sec.group(1).lower()] if sec else None
            lead = p[:mv.start()].strip(' -–:')
            TITLE = re.compile(r'(Ordinance|Resolution|Municipal Order)\s+(Number\s+|No\.\s*)?20\d\d', re.I)
            RESULT = re.compile(r'^(#+\s*)?(motion|ordinance|resolution)\s+(passes|carried|fails|failed)|^the motion', re.I)
            real = [c for c in ctx if not RESULT.match(c)]
            item, note = '', ''
            if len(lead) > 12:
                item = lead
            else:
                for back in range(1, min(4, len(real)) + 1):
                    c = real[-back]
                    between = real[len(real) - back + 1:]
                    if back > 1 and not all(re.match(r'(this|the|it)\b', b, re.I) for b in between):
                        break
                    if TITLE.search(c):
                        item = c
                        note = ' '.join(real[len(real) - back + 1:])
                        break
                if not item:
                    item = real[-1] if real else (motions[-1]['item'] if motions else '')
            for kw in ('executive session', 'public hearing'):
                if kw in p[mv.start():].lower() and kw not in item.lower():
                    hit = [c for c in real if kw in c.lower()]
                    item = hit[-1] if hit else (motions[-1]['item'] if motions and kw in motions[-1]['item'].lower() else item)
                    note = ''
            km = re.search(r'(Ordinance|Resolution|Municipal Order)\s+(Number\s+|No\.\s*)?20\d\d', item)
            if km and km.start() > 0:
                item = item[km.start():]
            body = p[mv.start():]
            rec = {'mover': mover, 'seconder': seconder, 'item': item, 'context': note, 'motion_text': body}
            low = body.lower()
            ayes = nays = abst = None
            yn = []
            j = i + 1
            VL = re.compile(r'(?:Mr\.|Ms\.|Mrs\.|Dr\.)\s*([A-Za-z]+)\s*[-–:]\s*(yes|no|aye|nay|absent|abstain|pass|recused)\b', re.I)
            while j < len(paras) and (VL.match(paras[j].lstrip('| ')) or (yn == [] and re.match(r'(mayor rogers called for a roll call|the roll call vote)', paras[j], re.I))):
                yn += VL.findall(paras[j])
                j += 1
            tm = re.search(r'(?<![\d-])(\d{1,2})\s*[-–]\s*(\d{1,2})(?![\d-])', body) or (re.search(r'(?<![\d-])(\d{1,2})\s*[-–]\s*(\d{1,2})(?![\d-])', paras[i + 1]) if i + 1 < len(paras) and re.search(r'pass|carried|fail', paras[i + 1], re.I) else None)
            if tm:
                rec['stated_tally'] = [int(tm.group(1)), int(tm.group(2))]
            if re.search(r'all (members )?(present(ed)? )?vote[ds]? (aye|yes)|all voted aye|unanimous', low):
                rec['method'] = 'all_present'
                rec['outcome'] = 'passed'
            elif yn:
                rec['method'] = 'roll_call'
                ayes, nays, abst = [], [], []
                for nm, v in yn:
                    k = ALIAS.get(nm.lower())
                    v = v.lower()
                    if not k:
                        continue
                    (ayes if v in ('yes', 'aye') else nays if v in ('no', 'nay') else abst if v in ('abstain', 'pass') else []).append(k)
                rec['ayes'], rec['nays'], rec['abstain'] = ayes, nays, abst
                rec['outcome'] = 'passed' if len(ayes) > len(nays) else 'failed'
                if j < len(paras) and not rec.get('stated_tally'):
                    t2 = re.search(r'(?:pass|carried|fail)\w*[^.]*?(\d{1,2})\s*[-–]\s*(\d{1,2})', paras[j], re.I)
                    if t2:
                        rec['stated_tally'] = [int(t2.group(1)), int(t2.group(2))]
                i = j - 1
            elif 'roll call' in low or (i + 1 < len(paras) and re.match(r'(ayes|mayor rogers called for a roll call)', paras[i + 1], re.I)):
                rec['method'] = 'roll_call'
                j = i + 1
                block = ''
                while j < len(paras) and re.match(r'(ayes|nays|abstain|absent|pass|mayor rogers called for a roll call)', paras[j], re.I):
                    block += ' ' + paras[j]
                    j += 1
                for lab, val in re.findall(r'(Ayes|Nays|Abstain(?:ed)?|Pass)\s*:\s*(.*?)(?=(?:Ayes|Nays|Abstain(?:ed)?|Pass)\s*:|$)', block, re.I):
                    lst = [] if re.search(r'\bnone\b', val, re.I) else names(val)
                    lab = lab.lower()
                    if lab.startswith('aye'):
                        ayes = lst
                    elif lab.startswith('nay'):
                        nays = lst
                    else:
                        abst = lst
                if j < len(paras) and not rec.get('stated_tally'):
                    t2 = re.search(r'(?:pass|carried|fail)\w*[^.]*?(\d{1,2})\s*[-–]\s*(\d{1,2})', paras[j], re.I)
                    if t2:
                        rec['stated_tally'] = [int(t2.group(1)), int(t2.group(2))]
                i = j - 1
                rec['ayes'], rec['nays'], rec['abstain'] = ayes, nays or [], abst or []
                if ayes is not None:
                    rec['outcome'] = 'passed' if len(ayes) > len(nays or []) else 'failed'
            else:
                m = re.search(r'vote was (\d+)\s*[-–]\s*(\d+)', low)
                rec['method'] = 'tally' if m else 'unclear'
                if m:
                    rec['tally'] = [int(m.group(1)), int(m.group(2))]
                if 'failed' in low:
                    rec['outcome'] = 'failed'
                elif m:
                    rec['outcome'] = 'passed' if int(m.group(1)) > int(m.group(2)) else 'failed'
            motions.append(rec)
            ctx = []
        else:
            if not re.match(r'(ayes|nays)\b', p, re.I):
                ctx.append(p)
        i += 1
    return {'date': date, 'kind': kind, 'present': present, 'absent': absent, 'late': late, 'motions': motions}


if __name__ == '__main__':
    idx = json.load(open(os.path.join(HERE, 'index.json')))
    rows = []
    for m in idx['categories'][0]['meetings']:
        mm, dd, yy = m['meeting_date'].split('/')
        for d in m['documents']:
            if 'Minutes' in d['type']:
                h = d['url'].rsplit('/', 1)[1][:-4]
                f = os.path.join(HERE, 'txt', h + '.md')
                if os.path.exists(f) and os.path.getsize(f) > 0:
                    r = parse(f, f'{yy}-{mm}-{dd}')
                    r['portal_date'] = f'{yy}-{mm}-{dd}'
                    r['hash'] = h
                    r['minutes_url'] = d['url'].replace('.gov//', '.gov/')
                    rows.append(r)
    json.dump(rows, open(os.path.join(HERE, 'parsed.json'), 'w'), indent=1)
    for r in sorted(rows, key=lambda r: r['date']):
        flag = '' if r['date'] == r['portal_date'] else f"  (portal says {r['portal_date']})"
        print(r['date'], r['kind'], 'present', len(r['present']), 'absent', r['absent'], 'motions', len(r['motions']), flag)
        for x in r['motions']:
            if x['method'] not in ('all_present',) or x.get('outcome') != 'passed':
                print('    ', x['method'], x.get('outcome'), x['mover'], x['seconder'], 'NAYS', x.get('nays'), '|', x['item'][:110])
