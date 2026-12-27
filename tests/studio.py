"""Cross-repo Chromium smoke test. Run with sibling mcretro.net and EK-1 checkouts."""
import json
import os
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

su = Path(__file__).resolve().parents[1]
ek = su.parent / 'EK-1'
site = su.parent / 'mcretro.net'
sb = site / 'projects/sb-1'


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


library = site / 'chirp/soundborb'
approved = {key+'.mp3' for key, tag in json.loads((library/'tags.json').read_text())['clips'].items()
            if tag['disposition']=='keep'}


def recording(route):
    # A random jam may request any approved original recording.
    name = urlparse(route.request.url).path.rsplit('/', 1)[-1]
    root = site / 'chirp/soundborb'
    if name in ('clips.json', 'tags.json'):
        path = root / name
    else:
        assert name in approved
        path = root / 'audio' / name
    route.fulfill(path=path, headers={'Access-Control-Allow-Origin': '*'})


def run(browser, base, width):
    context = browser.new_context(viewport={'width': width, 'height': 812}, has_touch=width<500)
    context.route('https://mcretro.net/**', recording)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    status = page.locator('#mms [role=status]')

    def click(label):
        before = urlparse(page.url).path
        if label in ('Try a Bird Jam','Export Project'):
            page.locator('#mms button').filter(has_text=label).first.click()
        else:
            page.locator(':is(#mms,.mms-guide) [title*="'+label+'"]').first.click()
        if label not in ("Play / Stop","Bird Keyboard","Export Project"):
            page.wait_for_url(lambda url: urlparse(url).path != before)
        expect(page.locator('#mms:not([inert])')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')

    page.goto(base+'/projects/sb-1/')
    expect(page.locator('#sb-pads .sb-pad')).to_have_count(12)
    expect(page.locator('#sb-volume')).to_have_value('100')
    page.click('#mms .memory')
    click('Try a Bird Jam')
    expect(status).to_contain_text('Press Play')
    expect(page.locator('#master')).to_have_value('100')
    expect(page.locator('#openBank')).to_be_hidden()
    expect(page.locator('.mms-guide')).to_contain_text('12 pads, 24 hits')
    if width > 820:
        fields = page.locator('.track-controls :is(input,select):visible').evaluate_all(
            'els => els.map(e => e.getBoundingClientRect().bottom)')
        assert max(fields)-min(fields)<1, fields
    expect(page.locator('.nameplate + .mms-guide')).to_be_visible()
    expect(page.locator('.utilities #bankTools')).to_have_count(1)
    page.click('#bankTools summary')
    expect(page.locator('#openBank')).to_be_visible()
    page.click('#bankTools summary')
    expect(page.locator('#tempo')).to_have_attribute('type','range')
    expect(page.locator('.tempo-row input[type=number]')).to_have_count(0)
    if width < 500:
        assert page.locator('#tempo').bounding_box()['y'] < page.locator('#play').bounding_box()['y']
    page.locator('#tempo').fill('137')
    page.locator('#tempo').press('ArrowUp')
    expect(page.locator('#tempo')).to_have_value('138')
    expect(page.locator('#lcdBpm')).to_have_text('138')
    expect(page.locator('#tempoValue')).to_have_text('138 BPM')
    if width < 500:
        assert page.locator('#matrix').bounding_box()['y'] < 550
    page.locator('.mms-guide button').click()
    page.wait_for_url('**/projects/ek-1/**')
    expect(page.locator('#mms:not([inert])')).to_be_visible()
    assert page.locator('#keys').bounding_box()['y'] < 700
    expect(page.locator('#volume')).to_have_value('100')
    expect(page.locator('#backingVolume')).to_have_value('100')
    expect(page.locator('#tempoValue')).to_have_text('138 BPM')
    page.locator('#tempo').fill('30')
    page.locator('#volume').evaluate("e=>{e.value=61;e.dispatchEvent(new Event('input',{bubbles:true}))}")
    click('Play / Stop')
    expect(page.locator('.mms-guide .extras button').first).to_contain_text('Stop Beat')
    expect(status).to_contain_text('Playing backing')
    page.wait_for_function("EK1.state.transport==='midi' && EK1.state.midiNotes===24 && EK1.outputPeak()>0.00001")
    page.wait_for_function("Math.abs(EK1.state.effectiveBpm-30)<.01")
    page.locator('#tempo').fill('300')
    page.wait_for_function("Math.abs(EK1.state.effectiveBpm-300)<.01")
    page.locator('#tempo').fill('116')
    click('Play / Stop')
    expect(page.locator('#tempoValue')).to_have_text('116 BPM')
    click('Play / Stop')
    page.wait_for_function("EK1.state.transport==='midi' && Math.abs(EK1.state.effectiveBpm-116)<.01")
    click('Bird Keyboard')
    assert page.evaluate("EK1.state.engine==='soundfont' && EK1.state.transport==='midi'")
    page.locator('#backingVolume').evaluate("e=>{e.value=0;e.dispatchEvent(new Event('input',{bubbles:true}))}")
    page.wait_for_timeout(450)
    assert page.evaluate("EK1.state.transport==='midi' && EK1.outputPeak()<0.00001")
    page.keyboard.down('z')
    page.wait_for_function("EK1.outputPeak()>0.00001",timeout=2000)
    page.keyboard.up('z')
    click('Choose Sounds')
    expect(page.locator('#mms .session span')).to_contain_text('116 BPM')
    pad = page.locator('#sb-pads .sb-pad').first
    number = '002' if pad.get_attribute('data-clip-id') == 'beep-boop-001' else '001'
    sample = 'beep-boop-' + number
    pad.click()
    page.locator(f'#sb-clips [data-id="{sample}"]').click()
    page.click('#sb-assign')
    # The guide and nameplate must commit to the same local project.
    page.locator('.mms-guide button').click()
    page.wait_for_url('**/projects/su-1/**')
    expect(page.locator('#mms:not([inert])')).to_be_visible()
    label = 'Triple Chirp' if number == '001' else 'Double Chirp'
    expect(page.locator('#trackName')).to_have_value(f'#{number} {label}')
    expect(page.locator('#tempoValue')).to_have_text('116 BPM')
    expect(page.locator('#tempo')).to_have_value('116')
    assert len(page.evaluate('StepUpDiagnostics.audibleTracks')) == 12
    click('Edit Sounds')
    expect(page.locator('#sb-pads .sb-pad').first).to_have_attribute('data-clip-id',sample)
    click('Play on Keyboard')
    expect(page.locator('#volume')).to_have_value('61')
    click('Bird Keyboard')
    page.wait_for_function("EK1.state.soundfont && EK1.state.engine==='soundfont'")
    assert page.evaluate("EK1.state.engine==='soundfont'")
    page.keyboard.press('z')
    expect(page.locator('#displayMain')).to_have_text(f'#{number} {label}')
    click('Edit Beat')
    page.click('#mms .memory')
    with page.expect_download() as download:
        click('Export Project')
    path = download.value.path()
    project = json.loads(path.read_text())
    assert project['pattern']['tempo']==116
    assert len(project['pattern']['tracks'][0]['events']) == 4
    original = page.url
    page.locator('#mms input[type=file]').set_input_files(path)
    page.wait_for_url(lambda url: url != original)
    expect(status).to_contain_text('Press Play')
    expect(page.locator('#tempo')).to_have_value('116')
    stale = context.new_page()
    stale.goto(page.url)
    expect(stale.locator('#mms [role=status]')).to_contain_text('Press Play')
    page.fill('#tempo','117')
    page.locator('#tempo').blur()
    expect(page.locator('#mms .message')).to_have_text('Saved locally')
    stale.fill('#tempo','118')
    stale.locator('#tempo').blur()
    expect(stale.locator('#mms [role=status]')).to_contain_text('another tab')
    stale.click('#mms .memory')
    stale.once('dialog',lambda dialog: dialog.accept())
    stale.click('.storage [data-delete]')
    expect(stale.locator('#mms .message')).to_contain_text('another tab')
    stale.close()
    page.reload()
    expect(page.locator('#tempo')).to_have_value('117')
    # Example adds to a live bank, without losing the kit or duplicating hits.
    page.click('#example')
    expect(page.locator('#status')).to_contain_text('applied to your samples')
    expect(page.locator('#tempo')).to_have_value('117')
    hits = page.locator('.step[aria-pressed=true]')
    count = hits.count()
    def cells():
        return hits.evaluate_all("els=>els.map(e=>[e.dataset.track,e.dataset.step])")
    first = cells()
    assert count == 12
    page.click('#example')
    expect(hits).to_have_count(count)
    assert set(map(tuple, first)).isdisjoint(map(tuple, cells()))
    page.click('#mms .memory')
    with page.expect_download() as download:
        click('Export Project')
    updated = json.loads(download.value.path().read_text())
    for old, new in zip(project['pattern']['tracks'], updated['pattern']['tracks'], strict=True):
        assert all(event['generated'] for event in new['events'])
        assert {**new, 'events': old['events']} == old
        if old['type'] == 'midi':
            assert old == new
    page.keyboard.press('Escape')
    # Shortening preserves all pages, including through a trip to EK-1 and SB-1.
    before = cells()
    expect(page.locator('.timing input[type=range]')).to_have_count(3)
    page.fill('#length','8')
    expect(page.locator('#lengthValue')).to_have_text('8 STEPS')
    page.locator('#length').blur()
    expect(page.locator('th.outside')).to_have_count(8)
    expect(page.locator('.step.outside:disabled')).to_have_count(96)
    active = page.locator('.step[aria-pressed=true]:enabled').count()
    assert 0 < active < len(before)
    click('Jam Along')
    click('Play / Stop')
    page.wait_for_function(f"EK1.state.transport==='midi' && EK1.state.midiNotes==={active}")
    click('Choose Sounds')
    page.locator('.mms-guide button').click()
    page.wait_for_url('**/projects/su-1/**')
    expect(page.locator('#mms:not([inert])')).to_be_visible()
    expect(page.locator('#length')).to_have_value('8')
    assert cells() == before
    page.fill('#length','32')
    page.locator('#length').blur()
    expect(page.locator('#lcdEvents')).to_contain_text('024')
    assert cells() == before
    # A fresh roll uses every pad and leaves room in the bar. Re-entering
    # a generated step turns it into a hand-placed hit.
    page.once('dialog',lambda dialog: dialog.accept())
    page.click('#clear')
    page.click('#example')
    roll = cells()
    assert len(roll) == len({track for track, step in roll}) == len({step for track, step in roll}) == 12
    track, step = roll[-1]
    edited = page.locator(f'.step[data-track="{track}"][data-step="{step}"]')
    edited.click()
    edited.click()
    page.click('#example')
    expect(edited).to_have_attribute('aria-pressed','true')
    click('Edit Sounds')
    expect(page.locator('#sb-pads .sb-pad:disabled')).to_have_count(0)
    expect(page.locator('#sb-bank-note')).not_to_contain_text('Only 4')
    expect(page.locator('.quick-start li')).to_have_count(3)

    # Assigning sounds to a MIDI sketch keeps the rhythm and opens every pad.
    page.goto(base+'/projects/su-1/')
    page.click('#example')
    expect(hits).to_have_count(31)
    midi = cells()
    page.click('#example')
    expect(hits).to_have_count(31)
    assert cells() != midi
    sketch = cells()
    click('Edit Sounds')
    expect(page.locator('#sb-pads .sb-pad:disabled')).to_have_count(0)
    expect(page.locator('#sb-target option:disabled')).to_have_count(0)
    for index,clip in [(8,'beep-boop-001'),(9,'beep-boop-002')]:
        page.select_option('#sb-target',str(index))
        page.click(f'#sb-clips [data-id="{clip}"]')
        page.click('#sb-assign')
    expect(page.locator('#sb-pads [data-clip-id]')).to_have_count(12)
    groups=page.locator('#sb-pads .sb-pad').evaluate_all(
        "pads=>pads.map(p=>SoundBorbNames.lookup(p.dataset.clipId,Number(p.querySelector('small').dataset.id.slice(1))).group)")
    assert all(g in ('Clicks','Crunches','Rustles') for i,g in enumerate(groups) if i not in (8,9))
    page.locator('.mms-guide button').click()
    page.wait_for_url('**/projects/su-1/**')
    expect(page.locator('#mms:not([inert])')).to_be_visible()
    assert cells() == sketch
    page.click('#example')
    assert len({row for row,step in cells()}) == 12
    click('Edit Sounds')
    for index,clip in [(8,'beep-boop-001'),(9,'beep-boop-002')]:
        expect(page.locator('#sb-pads .sb-pad').nth(index)).to_have_attribute('data-clip-id',clip)
    # Hand-entered MIDI stays protected.
    page.goto(base+'/projects/su-1/')
    page.locator('.step').first.click()
    click('Edit Sounds')
    expect(page.locator('#sb-pads .sb-pad:disabled')).to_have_count(1)
    # Starting at the keyboard works before a kit or pattern exists.
    page.goto(base+'/projects/ek-1/')
    expect(page.locator('#mms:not([inert])')).to_be_visible()
    expect(page.locator('#tempoValue')).to_have_text('120 BPM')
    page.locator('#tempo').fill('207')
    click('Edit Beat')
    expect(page.locator('#tempo')).to_have_value('207')
    expect(page.locator('.step[aria-pressed=true]')).to_have_count(0)
    page.once('dialog', lambda dialog: dialog.accept())
    page.click('#example')
    expect(page.locator('#tempo')).to_have_value('207')
    for directory in (su, ek):
        page.goto(base+'/'+directory.name+'/index.html')
        assert not page.locator('#mms').count()
        assert page.evaluate('!!(window.StepUpDiagnostics || window.EK1)')
    assert not errors, errors
    context.close()
    print('PASS six handoffs, backing, pad swap, portable project, conflict and standalone',width)



def random_jams(browser, base):
    context = browser.new_context()
    context.route('https://mcretro.net/**', recording)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.goto(base+'/projects/sb-1/')
    sizes = {}
    def check_header(title):
        expect(page.locator('#mms:not([inert])')).to_be_visible()
        expect(page.locator('.nameplate h1')).to_have_text(title)
        expect(page).to_have_title(title+' - McRetro Music Studio')
        expect(page.locator('.nameplate .version')).to_have_count(0)
        expect(page.locator('.utilities .quick-start li')).to_have_count(3)
        for width in (320, 390, 768, 1041, 1440):
            page.set_viewport_size({'width':width,'height':850})
            positions = page.evaluate("""() => {
              const rect = el => {const r=el.getBoundingClientRect();return [r.x,r.y,r.height,r.width].map(Math.round)};
              const labels = [...document.querySelectorAll('.nameplate h1,.nameplate h1+p')];
              const buttons = [...document.querySelectorAll('#mms .routes button,#mms .memory,.mms-guide,.mms-guide strong')];
              return [...labels.map(el=>rect(el).slice(0,3)), ...buttons.map(el=>el.closest(".mms-guide")?rect(el).slice(0,2):rect(el))];
            }""")
            assert len(positions) == 8
            for selector in ('.mms-guide', 'footer', '#mms'):
                text = page.locator(selector).inner_text()
                assert not set(text).intersection('\u00b7\u2013\u2014\u2026'), text
            expect(page.locator('footer > span')).to_have_text(title+' (McRetro Music Studio)')
            assert positions == sizes.setdefault(width, positions), (title, width, positions, sizes[width])
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    def project():
        with page.expect_download() as download:
            page.click('#mms [data-save]')
        return json.loads(download.value.path().read_text())

    check_header('SoundBorb SB-1')
    eligible = {c['id'] for c in json.loads((library/'clips.json').read_text())['clips']
                if c['duration'] <= 1.5 and c['id']+'.mp3' in approved}
    kits, beats, ids = set(), [], set()
    for source in ('sb', 'su', 'ek', 'ek'):
        page.click('#mms .memory')
        before = page.url
        if source == 'sb':
            expect(page.locator('[data-jam-expiry]')).to_have_value('0')
            page.select_option('[data-jam-expiry]', '30')
        if source == 'su':
            # A failed lookup must leave the current kit intact and allow retry.
            page.route('**/tags.json', lambda route: route.abort(), times=1)
            page.click('#mms .session button')
            expect(page.locator('#mms .message')).to_contain_text('Could not start a jam')
            assert project()['pattern'] == first['pattern']
        page.click('#mms .session button')
        page.wait_for_url(lambda url: url != before)
        check_header('Electronic Keyboard EK-1' if source=='ek' else 'StepUp SU-1')
        page.click('#mms .memory')
        expect(page.locator('[data-jam-expiry]')).to_have_value('30')
        expect(page.locator('[data-expiry]')).to_have_value('30')
        jam = project()
        assert 'expiryDays' not in jam and jam['name'].endswith(' Jam '+jam['id'][:5].upper())
        assert page.locator('#mms .session span').text_content().count('BPM') == 1
        assert page.locator('#mms dialog p').first.evaluate("el=>getComputedStyle(el).fontSize") == '14px'
        assert jam['id'] not in ids
        ids.add(jam['id'])
        pattern = jam['pattern']
        kit = {t['sample']['id'] for t in pattern['tracks']}
        assert len(kit) == 12 and kit <= eligible and kit.isdisjoint(kits)
        kits = kit
        assert 96 <= pattern['tempo'] <= 120 and pattern['lengthTicks'] == 32 * pattern['stepTicks']
        assert all(t['events'] for t in pattern['tracks'])
        ticks = {e['tick'] for t in pattern['tracks'] for e in t['events']}
        assert len(ticks) == 24 and ticks != beats
        beats = ticks
        page.keyboard.press('Escape')
        if source == 'sb':
            first, original = jam, page.url
        elif source == 'su':
            page.click('#mms [title="Jam Along"]')
            page.wait_for_url('**/projects/ek-1/**')
            expect(page.locator('#mms:not([inert])')).to_be_visible()
    page.goto(original)
    page.click('#mms .memory')
    assert project()['pattern'] == first['pattern']
    assert not errors, errors
    context.close()
    print('PASS random jams on all instruments, retry, saved beat and aligned headers')


def storage(browser, base):
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    url = base+'/projects/su-1/'
    page.goto(url)
    page.click('#mms .memory')
    expiry = page.locator('[data-expiry]')
    expect(expiry).to_have_value('0')
    page.fill('#mms input[maxlength]', 'Short stay')
    expiry.select_option('7')
    expect(page.locator('#mms .message')).to_have_text('Saved locally')
    with page.expect_download() as download:
        page.click('[data-save]')
    assert 'expiryDays' not in json.loads(download.value.path().read_text())
    page.reload()
    page.click('#mms .memory')
    expect(expiry).to_have_value('7')
    assert page.locator('#mms dialog').evaluate('d=>d.scrollWidth<=d.clientWidth')
    # Age only this isolated browser context. Keep a legacy record with no expiry.
    page.evaluate("""async()=>{
      const db=await new Promise(r=>{const q=indexedDB.open('McRetro Music Studio');q.onsuccess=()=>r(q.result)});
      const tx=db.transaction('projects','readwrite'), store=tx.objectStore('projects');
      const req=store.getAll();
      req.onsuccess=()=>{
        const [project]=req.result;
        const old=Date.now()-8*86400000;
        store.put({...project,updated:old});
        store.put({...project,id:'recent',name:'Recent',updated:Date.now()-6*86400000});
        store.put({...project,id:'legacy',name:'Legacy',updated:old,expiryDays:undefined});
      };
      return new Promise(r=>tx.oncomplete=()=>{db.close();r()});
    }""")
    page.goto(base+'/projects/ek-1/')
    page.click('#mms .memory')
    recent = page.locator('#mms .recent')
    expect(recent).not_to_contain_text('Short stay')
    expect(recent).to_contain_text('Legacy')
    expect(recent).to_contain_text('Recent')
    page.once('dialog', lambda dialog: dialog.dismiss())
    recent.locator('[data-delete]').first.click()
    expect(recent).to_contain_text('Recent')
    page.once('dialog', lambda dialog: dialog.accept())
    recent.locator('[data-delete]').first.click()
    expect(recent).not_to_contain_text('Recent')
    recent.locator('button').filter(has_text='Legacy').click()
    page.wait_for_url('**/?mms=legacy')
    page.click('#mms .memory')
    expect(expiry).to_have_value('0')
    page.once('dialog', lambda dialog: dialog.accept())
    page.click('#mms .storage [data-delete]')
    page.wait_for_url('**/projects/ek-1/')
    page.click('#mms .memory')
    expect(recent).to_be_empty()
    page.context.close()
    print('PASS expiry after last edit, legacy storage, local-only settings and confirmed deletion')


with TemporaryDirectory() as folder, sync_playwright() as pw:
    root = Path(folder)
    dest = root / 'projects/sb-1'
    dest.mkdir(parents=True)
    for path in sb.iterdir():
        if path.suffix in ('.css','.js','.html'):
            (dest/path.name).symlink_to(path)
    for name in ('studio.css','studio.js','sounds.js'):
        assert (su/name).read_bytes()==(ek/name).read_bytes()==(sb/name).read_bytes()
    for directory in (su,ek):
        (root/directory.name).symlink_to(directory)
    (root/'chirp').symlink_to(site/'chirp')
    (root/'projects/su-1').symlink_to(su)
    (root/'projects/ek-1').symlink_to(ek)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=folder)) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
        random_jams(browser,'http://127.0.0.1:'+str(server.server_port))
        storage(browser,'http://127.0.0.1:'+str(server.server_port))
        for width in (375,1280):
            run(browser,'http://127.0.0.1:'+str(server.server_port),width)
        browser.close()
        server.shutdown()
