import {test,expect} from '@playwright/test';
test('public trip loads bundled track and guest review',async({page})=>{
 await page.route('https://**/*',r=>r.abort());
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Tóc Tiên × Thị Vải'})).toBeVisible();
 await page.getByRole('tab',{name:'Bản đồ',exact:true}).click();await expect(page.locator('.track').first()).toContainText('21341 điểm GPS');
 await expect(page.locator('.leaflet-overlay-pane path').first()).toBeVisible();
 await expect(page.getByRole('button',{name:'Đăng nhập Google'})).toBeVisible();
 await page.getByRole('tab',{name:'Lịch trình',exact:true}).click();await expect(page.getByRole('heading',{name:'Lịch trình'})).toBeVisible();
});
test('personal checklist persists',async({page})=>{
 await page.route('https://**/*',r=>r.abort());await page.goto('/');
 await page.getByRole('tab',{name:'Checklist',exact:true}).click();const c=page.locator('#gear input[type=checkbox]').first();await c.check();await page.reload();await expect(c).toBeChecked();
});
test('review entry points are inline, not duplicate itinerary cards',async({page})=>{await page.route('https://**/*',r=>r.abort());await page.goto('/');await expect(page.locator('#itinerary [data-review-section]')).toHaveCount(5);await expect(page.locator('#review [data-review-section]')).toHaveCount(0);await expect(page.locator('#itinerary [data-review-section="departure"] a')).toHaveAttribute('href','#review');await expect(page.locator('#itinerary')).toContainText('ĐH Sư phạm Kỹ thuật TP.HCM');});

test('itinerary uses separated cards and fits viewport',async({page})=>{await page.route('https://**/*',r=>r.abort());await page.goto('/#itinerary');const cards=page.locator('#itinerary .itinerary-card');await expect(cards).toHaveCount(9);await expect(cards.first()).toHaveCSS('border-top-style','solid');await expect(cards.first()).toHaveCSS('background-color','rgb(255, 255, 255)');await expect(page.locator('.timeline-marker')).toHaveCount(9);const bounds=await cards.evaluateAll(nodes=>nodes.map(n=>({top:n.getBoundingClientRect().top,bottom:n.getBoundingClientRect().bottom})));expect(bounds[1].top-bounds[0].bottom).toBeGreaterThanOrEqual(12);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();});
