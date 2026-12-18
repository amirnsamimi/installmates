from playwright.sync_api import sync_playwright,expect
from uuid import uuid4
import os
def reports(p):
 p.locator('#menu').click();p.locator('[data-section=reports]').click()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROME'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-crash-reporter','--disable-crashpad','--single-process','--no-zygote','--disable-gpu'])
 c=b.new_context(viewport={'width':390,'height':844});p=c.new_page();p.goto('http://127.0.0.1:3000')
 email='browser-'+uuid4().hex+'@example.invalid'; password=uuid4().hex
 p.locator('#switch').click();p.locator('#email').fill(email);p.locator('#pw').fill(password);p.locator('#auth button').click();expect(p.locator('#new')).to_be_visible()
 p.evaluate('navigator.serviceWorker.ready');p.reload()
 p.locator('#new').click();p.locator('#title').fill('آزمون اقساط');p.locator('#amount').fill('۱۲۰۰۰۰');p.locator('#dd').fill('۲۵');p.locator('#plan button.primary').click()
 p.locator('[data-plan]').click();expect(p.locator('.row')).to_have_count(12)
 p.wait_for_function("!document.querySelector('#sync').textContent.includes('ارسال')")
 p.locator('#editPlan').click();p.locator('#title').fill('وام ویرایش شده');p.locator('#plan button.primary').click();expect(p.locator('h1')).to_have_text('وام ویرایش شده')
 assert len(set(p.locator('.row button').evaluate_all('els=>els.map(e=>Math.round(e.getBoundingClientRect().left))')))==1
 p.locator('[data-pay]').first.click();p.locator('#ok').click();p.locator('[data-undo]').click();p.locator('#ok').click();expect(p.locator('[data-undo]')).to_have_count(0)
 expect(p.locator('#editPlan')).to_have_count(0)
 p.wait_for_function("!document.querySelector('#sync').textContent.includes('ارسال')")
 owner=p.evaluate("JSON.parse(localStorage.getItem('gh-user')).id")
 saved=c.request.post('http://127.0.0.1:3000/api/ledger',data={'action':'read','owner':owner}).json()['plans'][0]
 assert c.request.post('http://127.0.0.1:3000/api/ledger',data={'action':'edit','owner':owner,'plan':saved}).status==409
 reports(p);p.locator('[data-tab=pending]').click();expect(p.locator('.row')).to_have_count(12)
 p.wait_for_function("!document.querySelector('#sync').textContent.includes('ارسال')")
 print('PASS registration and 12 monthly Shamsi installments')
 c.set_offline(True);p.reload();reports(p);p.locator('[data-tab=pending]').click();p.locator('[data-pay]').first.click();p.locator('#ok').click();expect(p.locator('.row')).to_have_count(11)
 p.reload();reports(p);p.locator('[data-tab=pending]').click();expect(p.locator('.row')).to_have_count(11)
 print('PASS offline reload, payment and persistent pending report')
 c.set_offline(False);p.wait_for_function("!document.querySelector('#sync').textContent.includes('ارسال')")
 p.locator('#exit').click();p.locator('#email').fill(email);p.locator('#pw').fill(password);p.locator('#auth button').click();reports(p);p.locator('[data-tab=month]').click();expect(p.locator('.paid')).to_have_count(1)
 p.locator('[data-tab=year]').click();assert p.locator('.row').count()>=1
 p.locator('[data-tab=pending]').click();expect(p.locator('.row')).to_have_count(11);assert p.locator('.card b').first.inner_text()=='۱٬۳۲۰٬۰۰۰'
 print('PASS synced payment after fresh login; monthly, yearly and pending reports')
 p.locator('#menu').click();p.locator('[data-section=dashboard]').click();p.locator('[data-plan]').click()
 p.locator('#settle').click();p.locator('#cancel').click();expect(p.locator('.paid')).to_have_count(1)
 p.locator('#settle').click();p.locator('#approve').click();expect(p.locator('.paid')).to_have_count(12)
 p.wait_for_function("!document.querySelector('#sync').textContent.includes('ارسال')")
 assert len(c.request.post('http://127.0.0.1:3000/api/ledger',data={'action':'read','owner':p.evaluate("JSON.parse(localStorage.getItem('gh-user')).id")}).json()['paid'])==12
 p.locator('#deletePlan').click();p.locator('#cancel').click();expect(p.locator('.paid')).to_have_count(12)
 p.locator('#deletePlan').click();p.locator('#approve').click();expect(p.locator('h1')).to_have_text('داشبورد')
 p.wait_for_function("!document.querySelector('#sync').textContent.includes('ارسال')")
 assert c.request.post('http://127.0.0.1:3000/api/ledger',data={'action':'read','owner':p.evaluate("JSON.parse(localStorage.getItem('gh-user')).id")}).json()=={'plans':[],'paid':[]}
 print('PASS canceled and confirmed settlement and deletion, verified database state')
 uid=p.evaluate("JSON.parse(localStorage.getItem('gh-user')).id");p.locator('#exit').click();p.locator('#switch').click() if 'حساب ندارید' in p.locator('#switch').inner_text() else None
 p.locator('#email').fill('other-'+email);p.locator('#pw').fill(password);p.locator('#auth button').click();reports(p);p.locator('[data-tab=pending]').click();expect(p.locator('.row')).to_have_count(0)
 response=c.request.post('http://127.0.0.1:3000/api/ledger',data={'action':'read','owner':uid});assert response.status==401
 print('PASS second account isolated; cross-account read rejected')
 b.close()
