"""Build data/city/minutes.json from parsed City Council minutes and the portal index."""
import json, re, os, sys
from parse import MEMBERS

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1]
rows = json.load(open(os.path.join(HERE, 'parsed.json')))
idx = json.load(open(os.path.join(HERE, 'index.json')))
PORTAL = 'https://www.murrayky.gov/agendaminutes'

MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']


def label(d):
    y, m, dd = d.split('-')
    return f'{MONTHS[int(m) - 1]} {int(dd)}, {y}'


def tidy(s):
    s = re.sub(r'<[^>]+>', '', s)
    s = s.replace('**', '')
    s = re.sub(r'\$\s*\\mathrm\{s\}\s*([\d\s.]+?)\s*\$', lambda m: '§' + m.group(1).replace(' ', ''), s)
    s = re.sub(r'^#+\s*', '', s)
    s = re.sub(r'\s+', ' ', s).strip()
    return s


def cut(s, n):
    s = tidy(s)
    if len(s) <= n:
        return s
    k = s.rfind(' ', 0, n)
    return s[:k].rstrip(',;:') + '…'


def motion_sentence(t):
    t = tidy(t)
    m = re.search(r'(All (members )?(present )?vote|Mayor Rogers called|The motion carried|The Roll Call|The vote was|There was a roll call|Motion carried|The Mayor called)', t, re.I)
    s = t[:m.start()].strip() if m else t
    return s.rstrip(' .;') + '.'


CATS = [
    ('Meetings & procedure', r'adjourn|minutes of the council|executive session|public hearing|consent agenda'),
    ('Appointments & boards', r'municipal order .*?(appoint|reappoint)|appoint|board of|commission'),
    ('Zoning & annexation', r'annex|zon(e|ing)|planning commission|r-\d|subdivision|street closing|closing an undeveloped street'),
    ('Budget & taxes', r'budget|tax|ad valorem|audit|bond|fee|rate|salary|insurance'),
    ('Contracts & bids', r'\bbid\b|bids|quote|contract|agreement|purchase'),
    ('Property & surplus', r'surplus|property|real estate'),
    ('Grants', r'grant|cdbg|lwcf'),
    ('Public safety', r'police|fire|chief|ems|911|public safety'),
    ('Parks & public works', r'park|pickleball|street|sidewalk|storm|water|sewer|gas|sanitation|paving|public works'),
]


def category(text):
    low = text.lower()
    out = [c for c, rx in CATS if re.search(rx, low)]
    return out[:2] or ['Other']


ITEM_FIX = {
    ('2022-08-11', 4): 'Robertson Road South appeal: the Planning Commission recommended R-4 Multi-Family zoning for a 16.935 acre tract at 1169 Robertson Road South (PVA Parcel 033-0-0027). After a public hearing, the Council considered whether to override that recommendation.',
    ('2022-08-11', 5): 'Ordinance 2022-1830 (zoning of the 16.935 acre tract at 1169 Robertson Road South, PVA Parcel 033-0-0027): amend the proposed zoning from R-4 Multi-Family to R-2 Single-Family.',
    ('2023-01-12', 1): 'Municipal Order 2023-001 appointing City Officials to Committees.',
    ('2023-01-12', 2): 'Municipal Order 2023-002 appointing City Officials to Boards and Commissions.',
    ('2023-01-12', 4): 'Resolution 2023-002 A Resolution authorizing the Joinder Agreement with KDC for participation in the eligible employees. City of Murray, Kentucky to enter and adopt the 457 Plan and the 401(k) Plan for the benefit of its eligible employees.',
    ('2023-01-12', 0): 'The minutes of the Council meeting of December 8, 2022 were presented for approval.',
}
NOTES = {
    ('2022-08-11', 1): 'The vote list in the minutes stops after eight names at a page break. The minutes state the motion carried 11-0 with Dr. Miller absent, so every member present is shown as voting yes.',
    ('2022-08-11', 4): 'The minutes show this roll call as a table under the heading "Robertson Road South Appeal." Every member present is listed as voting yes; Dr. Miller is listed absent.',
    ('2022-09-29', 3): 'The roll call in the minutes lists Mr. Roberts twice and does not list Ms. Rouse, who is recorded as present. The minutes state the result as 11-1. Ms. Rouse is shown as "not listed."',
    ('2022-12-08', 3): 'The roll call in the minutes lists Mr. Roberts twice and does not list Ms. Rouse, who is recorded as present. Ms. Rouse is shown as "not listed."',
    ('2022-12-08', 4): 'The roll call in the minutes lists Mr. Roberts twice and does not list Ms. Rouse, who is recorded as present. Ms. Rouse is shown as "not listed."',
    ('2022-12-08', 7): 'Ms. Seiber asked to be recused because a relative was being appointed. The minutes do not record a vote on this motion.',
    ('2023-09-28', 2): 'The roll call lists Ms. Rouse, who is recorded absent, and does not list Mr. Bolin, who is recorded present. The hub shows the roll call as written.',
    ('2023-09-28', 3): 'The roll call lists Ms. Rouse, who is recorded absent, and does not list Mr. Bolin, who is recorded present. The hub shows the roll call as written.',
    ('2022-11-22', 1): 'The minutes do not record a vote on this motion. The ordinances then received a first reading.',
}
MEETING_NOTES = {
    '2022-03-24': 'The attendance lines in these minutes list Ms. Cherry as both present and absent, and do not mention Mr. Bolin, Dr. Miller, Ms. Rouse or Dr. Young. The hub shows attendance as listed, with Ms. Cherry counted present. Members not mentioned have no vote shown for this meeting.',
    '2023-01-12': 'The scanned attendance line in these minutes is partly garbled ("Mr. Bolin Hudspeth"). The hub reads it as listing both Mr. Bolin and Mr. Hudspeth as present.',
    '2024-01-11': 'The City page lists these minutes under November 1, 2024. The minutes also say "Thursday, January 1, 2024" in the first sentence; the title says January 11, 2024.',
    '2023-11-09': 'The City page lists these special meeting minutes under January 19, 2023.',
}
ALL_PRESENT_FIX = {('2022-08-11', 1), ('2022-08-11', 4)}

agenda_by_date = {}
for cat in idx['categories']:
    if cat['category'].startswith('City Council'):
        for m in cat['meetings']:
            mm, dd, yy = m['meeting_date'].split('/')
            for d in m['documents']:
                if d['type'] == 'Agenda':
                    agenda_by_date[f'{yy}-{mm}-{dd}'] = d['url'].replace('.gov//', '.gov/')

meetings, motions = [], []
seen_dates = set()
for r in sorted(rows, key=lambda r: r['date']):
    date = r['date']
    mid = date + ('-special' if r['kind'] == 'special' else '')
    seen_dates.add(r['portal_date'])
    agenda = agenda_by_date.get(date) or agenda_by_date.get(r['portal_date'])
    present, absent = list(r['present']), [a for a in r['absent'] if a not in r['present']]
    if date == '2023-01-12' and 'bolin' not in present:
        present.insert(1, 'bolin')
    mnote = MEETING_NOTES.get(date)
    mlist = []
    for k, x in enumerate(r['motions']):
        key = (date, k)
        item = ITEM_FIX.get(key, x['item'])
        mt = tidy(x['motion_text'])
        routine = bool(re.search(r'adjourn', mt, re.I) or re.search(r'minutes of the council meeting', item, re.I) or re.search(r'(enter|end|exit|leave) (the )?executive session|(open|close|enter) the public hearing', mt, re.I))
        if re.search(r'adjourn', mt, re.I) and not re.search(r'public hearing', mt, re.I):
            item = 'Adjourn the meeting.'
        votes = {}
        method = x['method']
        if key in ALL_PRESENT_FIX:
            method = 'roll_call'
            x['ayes'], x['nays'], x['abstain'] = list(present), [], []
            x['outcome'] = 'passed'
        if method == 'all_present':
            for p in present:
                votes[p] = 'aye'
        elif method == 'roll_call':
            for p in x.get('ayes') or []:
                votes[p] = 'aye'
            for p in x.get('nays') or []:
                votes[p] = 'nay'
            for p in x.get('abstain') or []:
                votes[p] = 'abstain'
            for p in present:
                votes.setdefault(p, 'not_listed')
        for a in absent:
            votes.setdefault(a, 'absent')
        ayes = sum(1 for v in votes.values() if v == 'aye')
        nays = sum(1 for v in votes.values() if v == 'nay')
        outcome = x.get('outcome') or ('no_vote' if method == 'unclear' else 'unknown')
        if method == 'tally':
            outcome = x['outcome']
        if method == 'all_present':
            result = 'All members present voted yes'
        elif method == 'roll_call':
            result = f"Roll call {ayes}-{nays}, {'passed' if outcome == 'passed' else 'failed'}"
        elif method == 'tally':
            result = f"Vote {x['tally'][0]}-{x['tally'][1]}, {outcome}"
        else:
            result = 'No vote recorded in the minutes'
        note = NOTES.get(key)
        if method == 'tally' and not note:
            note = 'The minutes give the count but do not say how each member voted.'
        rec = {
            'id': f'{mid}-{k + 1:02d}', 'meeting_id': mid, 'date': date, 'seq': k + 1,
            'item': cut(item, 420), 'context': cut(x.get('context') or '', 300) or None,
            'motion': motion_sentence(x['motion_text']),
            'mover': x['mover'], 'seconder': x['seconder'],
            'method': method if method != 'unclear' else 'none', 'outcome': outcome, 'result': result,
            'stated_tally': x.get('stated_tally') or x.get('tally'),
            'votes': votes, 'routine': routine, 'category': ['Meetings & procedure'] if routine else category(item + ' ' + mt),
            'note': note, 'minutes_url': r['minutes_url'],
        }
        mlist.append(rec)
    split = [m for m in mlist if any(v == 'nay' for v in m['votes'].values()) or m['outcome'] == 'failed']
    meetings.append({
        'id': mid, 'date': date, 'date_label': label(date), 'kind': r['kind'],
        'agenda_url': agenda, 'minutes_url': r['minutes_url'],
        'present': present, 'absent': absent,
        'motion_count': len(mlist), 'split_votes': len(split),
        'portal_date': r['portal_date'] if r['portal_date'] != date else None,
        'note': mnote,
    })
    motions += mlist

# Agenda-only meetings (no minutes posted)
for d, url in sorted(agenda_by_date.items()):
    if d in seen_dates or d in {m['date'] for m in meetings}:
        continue
    meetings.append({'id': d + '-agenda', 'date': d, 'date_label': label(d), 'kind': 'regular', 'agenda_url': url, 'minutes_url': None,
                     'present': [], 'absent': [], 'motion_count': 0, 'split_votes': 0, 'portal_date': None,
                     'note': 'The City posted an agenda for this date but no minutes.'})
meetings.sort(key=lambda m: m['date'], reverse=True)


def board(name):
    for cat in idx['categories']:
        if cat['category'] == name:
            out = []
            for m in cat['meetings']:
                mm, dd, yy = m['meeting_date'].split('/')
                docs = {d['type']: d['url'].replace('.gov//', '.gov/') for d in m['documents']}
                out.append({'date': f'{yy}-{mm}-{dd}', 'agenda_url': docs.get('Agenda'), 'minutes_url': docs.get('Meeting Minutes')})
            return sorted(out, key=lambda x: x['date'], reverse=True)
    return []


members = {}
for k, name in MEMBERS.items():
    ms = [m for m in motions if k in m['votes']]
    dates = sorted({m['date'] for m in ms})
    members[k] = {'name': name, 'first': dates[0] if dates else None, 'last': dates[-1] if dates else None}
members['ross']['recorded_as'] = ['Ms. Elder', 'Ms. Ross']
members['ross']['name_note'] = 'The minutes call this member Ms. Elder through early 2023 and Ms. Ross after that. In the June 22, 2023 minutes both names appear for the same seat, and the City lists her email as rose.elder@murrayky.gov. The hub treats them as one member.'

data = {
    'compiled': '2026-12-21',
    'source': {'label': 'City of Murray, Agendas & Minutes', 'url': PORTAL,
               'how': 'On the City page, choose a category and press Search. The default view shows no results until a search is run.'},
    'coverage': {'from': min(m['date'] for m in motions), 'to': max(m['date'] for m in motions),
                 'note': 'The City posts approved Council minutes from January 2022 through April 2024. No later Council minutes were posted when the hub checked on December 21, 2026. Later votes will be added when the City posts them or the hub obtains them by records request.'},
    'portal_notes': [
        'The City page lists the January 11, 2024 minutes under the date November 1, 2024.',
        'The City page lists the November 9, 2023 special meeting minutes under the date January 19, 2023.',
        'The January 11, 2024 minutes say the meeting was held "Thursday, January 1, 2024." The title says January 11, which was a Thursday. The hub uses January 11.',
    ],
    'method': [
        'Each motion comes from the approved minutes PDF on the City website. The hub links every motion to that PDF.',
        'When the minutes say "All members present voted Aye," every member listed as present is shown as voting yes.',
        'When the minutes record a roll call, each member is shown exactly as listed. A member recorded present but missing from the roll call list is shown as "not listed."',
        'Absent members are taken from the "Council Members Absent" line.',
        'Routine motions (approving minutes, adjourning, opening or closing hearings, entering or leaving closed session) are kept but hidden by default.',
    ],
    'members': members,
    'meetings': meetings,
    'motions': motions,
    'boards': {'planning': board('Planning Commission'), 'bza': board('Board of Zoning Adjustments')},
}
json.dump(data, open(OUT, 'w'), indent=1, ensure_ascii=False)
print(len(meetings), 'meetings', len(motions), 'motions', sum(1 for m in motions if not m['routine']), 'substantive',
      sum(1 for m in motions if any(v == 'nay' for v in m['votes'].values())), 'with nays')
for k, v in members.items():
    print(k, v['first'], v['last'], sum(1 for m in motions if m['votes'].get(k) == 'aye'), sum(1 for m in motions if m['votes'].get(k) == 'nay'))
