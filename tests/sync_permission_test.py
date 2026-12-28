"""同期先ファイルの許可（切れ・再許可・拒否・あり）のテスト。

  py tests/sync_permission_test.py [調べる HTML]

必要なもの: Python の playwright と Chromium（アプリ本体には不要）。
毎回まっさらなブラウザを使い、同期先はブラウザ内の試験用ファイル（OPFS）なので、本物のデータには触れない。
ハンドルは本物の FileSystemFileHandle で、許可の状態だけを差し替えている（OPFS は常に許可ありのため）。
"""
import asyncio
import json
import sys
from pathlib import Path

from playwright.async_api import async_playwright

HTML = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent.parent / "index.html").read_text(encoding="utf-8")
URL = "http://localhost:8799/"

# 許可の状態は localStorage の test.perm、確認の画面で選ばれる答えは test.answer
FAKE = """
(() => {
  const P = FileSystemFileHandle.prototype, G = k => localStorage.getItem('test.' + k);
  const getFile = P.getFile, createWritable = P.createWritable;
  const guard = m => { if (G('perm') !== 'granted') throw new DOMException("Failed to execute '" + m + "' on 'FileSystemFileHandle': The request is not allowed by the user agent or the platform in the current context.", 'NotAllowedError'); };
  window.asked = 0;
  P.queryPermission = async () => G('perm');
  P.requestPermission = async () => {
    if (G('perm') === 'granted') return 'granted';
    if (!navigator.userActivation.isActive) throw new DOMException('User activation is required', 'SecurityError');
    window.asked++;
    localStorage.setItem('test.perm', G('answer'));
    return G('answer');
  };
  P.getFile = async function () { guard('getFile'); return getFile.call(this); };
  P.createWritable = async function (...a) { guard('createWritable'); return createWritable.apply(this, a); };
  window.rawFile = async () => (await getFile.call(await (await navigator.storage.getDirectory()).getFileHandle('test.json'))).text();
  window.rawWrite = async t => { const w = await createWritable.call(await (await navigator.storage.getDirectory()).getFileHandle('test.json', {create: true})); await w.write(t); await w.close(); };
})();
"""

BADGE = ".hacts .syncbadge"


class App:
    def __init__(self, page):
        self.page = page

    async def start(self):
        """許可ありで連携し、最初の保存まで済ませる"""
        p = self.page
        await p.goto(URL)
        await p.evaluate("""async () => {
          localStorage.setItem('test.perm', 'granted'); localStorage.setItem('test.answer', 'granted');
          await rawWrite('');
          const h = await (await navigator.storage.getDirectory()).getFileHandle('test.json');
          await idbPut('handles', {key: 'sync', handle: h, name: 'test.json', linkedAt: Date.now()});
          save();
        }""")
        await p.reload()
        await self.badge("同期済")

    async def perm(self, state, answer="granted"):
        await self.page.evaluate("([s, a]) => { localStorage.setItem('test.perm', s); localStorage.setItem('test.answer', a); }", [state, answer])

    async def add(self, name):
        await self.page.evaluate("n => { S.inbox.push({id: uid(), name: n, est: 5}); save(); render(); }", name)

    async def badge(self, text):
        await self.page.wait_for_function("([s, t]) => document.querySelector(s)?.textContent.includes(t)", arg=[BADGE, text], timeout=5000)

    async def click_badge(self):
        await self.page.click(BADGE)

    async def toast(self, text):
        await self.page.wait_for_function("t => document.getElementById('toast').textContent.includes(t)", arg=text, timeout=5000)
        assert "Failed to execute" not in await self.page.inner_text("#toast")

    async def file(self):
        return await self.page.evaluate("rawFile()")

    async def local(self):
        return await self.page.evaluate("localStorage.getItem('tccm.v1')")

    async def dirty(self):
        return await self.page.evaluate("localStorage.getItem('tccm.v1.dirty')")

    async def asked(self):
        return await self.page.evaluate("asked")


async def granted_saves_without_asking(a):
    await a.add("AAA")
    await a.badge("未保存")
    await a.badge("同期済")
    assert "AAA" in await a.file() and await a.dirty() == "0"
    await a.click_badge()
    await a.toast("同期ファイルへ保存しました")
    assert await a.asked() == 0


async def expired_while_open_auto_save(a):
    """開いたまま許可が切れる → 自動保存で気づき、ブラウザ側は残り、1 クリックで保存まで終わる"""
    before = await a.file()
    await a.perm("prompt")
    await a.add("AAA")
    await a.badge("未同期・許可切れ")
    await a.toast("許可が切れました")
    await a.add("BBB")
    assert await a.file() == before and await a.dirty() == "1"
    local = await a.local()
    assert "AAA" in local and "BBB" in local
    assert await a.asked() == 0, "操作なしで確認の画面を出さない"
    await a.click_badge()
    await a.toast("同期ファイルへ保存しました")
    await a.badge("同期済")
    saved = await a.file()
    assert "AAA" in saved and "BBB" in saved and await a.dirty() == "0" and await a.asked() == 1


async def expired_then_manual_save(a):
    """今回の不具合：許可ありと思ったまま「未保存」を押す → 同じ 1 クリックで許可と保存が済む"""
    await a.page.evaluate("S.settings.autoSync = false; save(); render()")
    await a.add("AAA")
    await a.badge("未保存")
    await a.perm("prompt")
    await a.click_badge()
    await a.toast("同期ファイルへ保存しました")
    assert "AAA" in await a.file() and await a.asked() == 1


async def expired_found_on_focus(a):
    await a.perm("prompt")
    await a.page.evaluate("window.dispatchEvent(new Event('focus'))")
    await a.badge("許可切れ")
    assert await a.asked() == 0


async def expired_after_reload(a):
    """許可切れのまま変更して再読み込みしても、変更は残り、古いファイルに置き換わらない"""
    await a.perm("prompt")
    await a.add("AAA")
    await a.badge("未同期・許可切れ")
    await a.page.reload()
    await a.badge("未同期・許可切れ")
    assert await a.page.evaluate("S.inbox.some(x => x.name === 'AAA')")
    await a.click_badge()
    await a.toast("同期ファイルへ保存しました")
    assert "AAA" in await a.file()


async def refused(a, answer):
    before = await a.file()
    await a.perm("prompt", answer)
    await a.add("AAA")
    await a.badge("未同期・許可切れ")
    await a.click_badge()
    await a.toast("許可されなかった")
    await a.badge("未同期・許可切れ")
    assert await a.file() == before and await a.dirty() == "1" and "AAA" in await a.local()
    await a.perm("prompt", "granted")
    await a.click_badge()
    await a.toast("同期ファイルへ保存しました")
    assert "AAA" in await a.file()


async def refused_denied(a):
    await refused(a, "denied")


async def refused_dismissed(a):
    await refused(a, "prompt")


async def newer_file_is_not_overwritten(a):
    """許可切れの間に別の PC がファイルを更新 → 再許可しても黙って上書きせず、確認を出す"""
    await a.perm("prompt")
    await a.add("AAA")
    await a.badge("未同期・許可切れ")
    other = json.loads(await a.file())
    other.update(rev="other-pc", savedAt=other["savedAt"] + 60000)
    other["inbox"] = [{"id": "z", "name": "ZZZ", "est": 5}]
    await a.page.evaluate("t => rawWrite(t)", json.dumps(other))
    await a.click_badge()
    await a.page.wait_for_selector("text=どちらの記録を使いますか？")
    await a.page.wait_for_timeout(1200)  # 自動保存の待ち時間（800ms）を過ぎても書かれない
    assert "ZZZ" in await a.file() and "AAA" not in await a.file() and "AAA" in await a.local()


async def lost_between_check_and_read(a):
    """確かめた直後に切れて getFile が失敗しても、英語のエラーを出さない"""
    await a.page.evaluate("S.settings.autoSync = false; save(); render()")
    await a.perm("prompt")
    await a.page.evaluate("FileSystemFileHandle.prototype.queryPermission = async () => 'granted'")
    await a.click_badge()
    await a.toast("許可が切れました")
    await a.badge("未同期・許可切れ")


async def settings_tab_keeps_typing(a):
    """設定タブで入力の途中に許可が切れても、入力は消えず、設定にも再開ボタンが出る"""
    p = a.page
    await p.evaluate("A.gosync()")
    await p.wait_for_selector("#syncset")
    await p.fill("#todoistToken", "typing")
    await p.evaluate("document.activeElement.blur()")
    await a.perm("prompt")
    await p.evaluate("save()")
    await p.wait_for_selector("#syncset [data-act=syncresume]")
    assert "未同期の変更あり" in await p.inner_text("#syncset")
    assert await p.input_value("#todoistToken") == "typing"
    await p.click("#syncset [data-act=syncresume]")
    await a.toast("同期ファイルへ保存しました")


TESTS = [granted_saves_without_asking, expired_while_open_auto_save, expired_then_manual_save, expired_found_on_focus,
         expired_after_reload, refused_denied, refused_dismissed, newer_file_is_not_overwritten,
         lost_between_check_and_read, settings_tab_keeps_typing]


async def run(browser, sem, test):
    async with sem:
        ctx = await browser.new_context(viewport={"width": 1280, "height": 800})
        errors = []
        try:
            page = await ctx.new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            await ctx.route("**/*", lambda r: r.fulfill(body=HTML, content_type="text/html; charset=utf-8") if r.request.url == URL else r.abort())
            await page.add_init_script(FAKE)
            app = App(page)
            await app.start()
            await test(app)
            assert not errors, errors
            print("OK  ", test.__name__)
            return True
        except Exception as e:
            toast = await page.evaluate("document.getElementById('toast')?.textContent")
            print("FAIL", test.__name__, "|", type(e).__name__, str(e).split("\n")[0], "| 通知:", toast)
            return False
        finally:
            await ctx.close()


async def main():
    sys.stdout.reconfigure(encoding="utf-8")
    async with async_playwright() as pw:
        browser = await pw.chromium.launch()
        sem = asyncio.Semaphore(4)
        results = await asyncio.gather(*(run(browser, sem, t) for t in TESTS))
        await browser.close()
    print(f"{sum(results)}/{len(results)} 件成功")
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
