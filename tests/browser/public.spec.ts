import {test,expect} from '@playwright/test';
test('public trip loads bundled track and guest review',async({page})=>{
 await page.route('https://**/*',r=>r.abort());
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Tóc Tiên × Thị Vải'})).toBeVisible();
 await expect(page.locator('.track').first()).toContainText('21341 điểm GPS');
 await expect(page.locator('.leaflet-overlay-pane path').first()).toBeVisible();
 await expect(page.getByRole('button',{name:'Đăng nhập Google'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Lịch trình'})).toBeVisible();
});
test('personal checklist persists',async({page})=>{
 await page.route('https://**/*',r=>r.abort());await page.goto('/');
 const c=page.locator('#gear input[type=checkbox]').first();await c.check();await page.reload();await expect(c).toBeChecked();
});
test('review entry points are inline, not duplicate itinerary cards',async({page})=>{await page.route('https://**/*',r=>r.abort());await page.goto('/');await expect(page.locator('#itinerary [data-review-section]')).toHaveCount(5);await expect(page.locator('#review [data-review-section]')).toHaveCount(0);await expect(page.locator('#itinerary [data-review-section="departure"] a')).toHaveAttribute('href','#review');await expect(page.locator('#itinerary')).toContainText('ĐH Sư phạm Kỹ thuật TP.HCM');});
