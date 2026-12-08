import time
from datetime import datetime, timezone

from test_api import ORIGIN, env, remote, setup_admin  # noqa: F401  (fixture reuse)


def visit(client, name='pageview', **extra):
    return client.post('/api/events', json={'name': name, 'path': '/?utm=x', 'device': 'desktop', **extra})


def test_events_are_counted_without_storing_addresses(env):  # noqa: F811
    client, app, clock = env
    a, b = remote(app), client
    assert visit(a, referrer='https://www.instagram.com/studiomint').status_code == 204
    visit(a, 'section_view', props={'section': 'work'})
    visit(b, referrer=f'{ORIGIN}/studio')
    visit(a, 'design_created', props={'template': 'kitchen'})
    visit(a, 'call_clicked')
    assert visit(a, 'not_a_real_event').status_code == 400
    assert client.post('/api/events', json={'name': 'pageview'}, headers={'dnt': '1'}).status_code == 204

    assert client.get('/api/analytics').status_code == 401
    setup_admin(client)
    report = client.get('/api/analytics?days=7').json()
    assert report['totals']['visitors'] == 2 and report['totals']['pageviews'] == 2
    assert report['totals']['designs'] == 1 and report['totals']['calls'] == 1
    assert {'label': 'instagram.com', 'count': 1} in report['referrers']
    assert {'label': 'Direct', 'count': 1} in report['referrers'], 'own-site referrers count as direct'
    assert report['pages'][0] == {'label': '/', 'count': 2}, 'query strings are dropped'
    assert report['sections'] == [{'label': 'work', 'count': 1}]
    assert len(report['series']) == 7 and report['series'][-1]['visitors'] == 2

    store = app.state.store
    rows = store.all('SELECT visitor FROM events')
    assert all('203.0.113.9' not in row['visitor'] and len(row['visitor']) == 20 for row in rows)

    # The next day uses a new salt, so the same person cannot be linked across days.
    first = {row['visitor'] for row in store.all('SELECT visitor FROM events')}
    clock.now += 86400
    visit(a)
    second = store.all("SELECT visitor FROM events WHERE day = ?", datetime.fromtimestamp(clock.now, timezone.utc).date().isoformat())
    assert second and second[0]['visitor'] not in first
    assert len(store.all('SELECT day FROM salts')) == 1


def test_enquiries_keep_an_optional_phone_number(env):  # noqa: F811
    client, app, clock = env
    clock.now = time.time()  # enquiries are stamped with the real date
    visitor = remote(app)
    good = {'name': 'Meera', 'email': 'meera@example.com', 'vision': 'A calm home.'}
    assert visitor.post('/api/enquiries', json={**good, 'phone': 'call me maybe'}).json()['code'] == 'invalid_phone'
    assert visitor.post('/api/enquiries', json={**good, 'phone': '+91 98480 22338'}).status_code == 201
    assert visitor.post('/api/enquiries', json=good).status_code == 201
    setup_admin(client)
    phones = sorted(item['phone'] for item in client.get('/api/enquiries').json())
    assert phones == ['', '+91 98480 22338']
    assert client.get('/api/analytics').json()['totals']['enquiries'] == 2


def test_old_events_are_purged(env):  # noqa: F811
    client, app, clock = env
    visit(client)
    clock.now += 86400 * 401
    visit(client)
    assert len(app.state.store.all('SELECT id FROM events')) == 1
