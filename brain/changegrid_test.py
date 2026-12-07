#!/usr/bin/python3
"""Test for brain/changegrid.py (guidance's change detector). Run with the system Python:

    /usr/bin/python3 -I brain/changegrid_test.py

Frames are drawn with cairo (real anti-aliased text, like a browser or a spreadsheet)
and shrunk by the SAME GStreamer chain windowcast.py uses, so the averaging is tested too.
No screen, no portal, no AI call.
"""
import os, sys, time, unittest
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import changegrid as cg
import cairo, gi
gi.require_version('Gst', '1.0')
from gi.repository import Gst

Gst.init(None)


class Shrinker:
    """appsrc (BGRA, like the PipeWire branch) → the detector's chain → grey grid bytes."""
    def __init__(self, w, h):
        self.w, self.h, self.i = w, h, 0
        self.p = Gst.parse_launch('appsrc name=src format=time caps=video/x-raw,format=BGRA,width=%d,height=%d,framerate=0/1 ! %s ! appsink name=sink sync=false' % (w, h, cg.scale_caps()))
        self.src, self.sink = self.p.get_by_name('src'), self.p.get_by_name('sink')
        self.p.set_state(Gst.State.PLAYING)

    def grid(self, surface):
        surface.flush()
        buf = Gst.Buffer.new_wrapped(bytes(surface.get_data()))
        buf.pts = self.i * Gst.SECOND // 10; self.i += 1
        self.src.emit('push-buffer', buf)
        s = self.sink.emit('pull-sample')
        b = s.get_buffer(); ok, info = b.map(Gst.MapFlags.READ)
        out = bytes(info.data); b.unmap(info)
        return out

    def close(self): self.p.set_state(Gst.State.NULL)


class Page:
    """A plain light page with a heading, a search field and some body text."""
    def __init__(self, w=1920, h=1200, field=(560, 290, 320, 38)):
        self.w, self.h, self.field = w, h, field
        self.typed, self.caret, self.focus, self.dropdown, self.scroll, self.cells = '', False, False, False, 0, {}

    def text(self, ctx, x, y, s, size=14, color=(0.15, 0.15, 0.15)):
        # cairo's own text (FreeType, anti-aliased); y is the top of the line, as in a layout
        ctx.select_font_face('Sans'); ctx.set_font_size(size)
        ctx.set_source_rgb(*color); ctx.move_to(x, y + size * 0.8); ctx.show_text(s)
        return ctx.text_extents(s).x_advance

    def draw(self):
        surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, self.w, self.h)
        ctx = cairo.Context(surf)
        ctx.set_source_rgb(0.98, 0.98, 0.97); ctx.paint()
        y0 = -self.scroll
        self.text(ctx, 80, 60 + y0, 'Order food near you', 28)
        for i in range(30):
            self.text(ctx, 80, 380 + i * 26 + y0, 'Restaurant %d  ·  North Indian, Chinese  ·  30 min  ·  4.%d stars' % (i, i % 10))
        fx, fy, fw, fh = self.field
        fy += y0
        ctx.set_line_width(2 if self.focus else 1)
        ctx.set_source_rgb(*((0.2, 0.45, 0.95) if self.focus else (0.8, 0.8, 0.8)))
        ctx.rectangle(fx + 0.5, fy + 0.5, fw, fh); ctx.stroke()
        tw = self.text(ctx, fx + 12, fy + 10, self.typed) if self.typed else 0
        if not self.typed and not self.focus: self.text(ctx, fx + 12, fy + 10, 'Search for restaurants', 14, (0.6, 0.6, 0.6))
        if self.caret:
            ctx.set_source_rgb(0.1, 0.1, 0.1); ctx.rectangle(fx + 13 + tw, fy + 9, 1.5, 20); ctx.fill()
        if self.dropdown:
            ctx.set_source_rgb(0.88, 0.88, 0.88); ctx.rectangle(fx + 2, fy + fh + 6, fw, 180); ctx.fill()  # its shadow
            ctx.set_source_rgb(1, 1, 1); ctx.rectangle(fx, fy + fh + 4, fw, 180); ctx.fill()
            for i, s in enumerate(['Pizza Hut', 'Domino\'s', 'La Pino\'z', 'Oven Story']):
                self.text(ctx, fx + 14, fy + fh + 18 + i * 40, s)
        # a spreadsheet strip: 1 px grid lines and cell values (Calc/Excel at 100 %)
        ctx.set_source_rgb(0.85, 0.85, 0.85); ctx.set_line_width(1)
        for c in range(9):
            ctx.move_to(1100 + c * 80 + 0.5, 60); ctx.line_to(1100 + c * 80 + 0.5, 300)
        for r in range(13):
            ctx.move_to(1100, 60 + r * 20 + 0.5); ctx.line_to(1740, 60 + r * 20 + 0.5)
        ctx.stroke()
        for (c, r), v in self.cells.items():
            self.text(ctx, 1100 + c * 80 + 4, 60 + r * 20 + 3, v, 13)
        return surf


def run(det, shr, page, t):
    return det.feed(shr.grid(page.draw()), t, page.w, page.h)


class DetectorTest(unittest.TestCase):
    def setUp(self):
        self.page = Page()
        self.shr = Shrinker(self.page.w, self.page.h)
        self.det = cg.Detector()
        self.det.set_base(self.shr.grid(self.page.draw()))
        self.det.feed(self.det.base, 0.0, self.page.w, self.page.h)

    def tearDown(self): self.shr.close()

    def caret_settled(self, t):
        """Focus the field and let the caret blink twice so the detector learns its box."""
        p = self.page
        p.focus = True; p.caret = True
        run(self.det, self.shr, p, t)
        for k in range(1, 4):
            p.caret = not p.caret
            run(self.det, self.shr, p, t + 0.53 * k)
        return t + 0.53 * 4

    def test_blinking_caret_is_ignored(self):
        # an empty field, and the caret right after typed text (it touches the letters)
        for typed in ('', 'pi', 'pizza', 'pizza margherita'):
            self.page.typed = typed
            t = self.caret_settled(1.0 + 100 * len(typed))
            self.det.set_base(self.shr.grid(self.page.draw()))
            for k in range(12):  # 6 s of blinking
                self.page.caret = not self.page.caret
                ev = run(self.det, self.shr, self.page, t + 0.53 * k)
                self.assertIsNone(ev, 'a blink after %r was reported as a change: %r' % (typed, ev))

    def test_typed_word_is_seen(self):
        t = self.caret_settled(1.0)
        self.det.set_base(self.shr.grid(self.page.draw()))
        seen = 0
        for i, ch in enumerate('pizza'):
            self.page.typed += ch; self.page.caret = True
            ev = run(self.det, self.shr, self.page, t + 0.15 * i)
            if ev: seen += 1
        self.assertGreaterEqual(seen, 4, 'keystrokes not seen as activity')
        self.assertTrue(ev and ev['base'], 'the typed word is not seen against the base')
        fx, fy, fw, fh = self.page.field
        x0, y0, x1, y1 = ev['base'][0][:4]
        self.assertTrue(fx - 16 <= x0 and x1 <= fx + fw + 16 and fy - 16 <= y0 and y1 <= fy + fh + 16, 'change box %r is not on the field' % ev['base'][0])

    def test_single_letter_still_counts_once(self):
        t = self.caret_settled(1.0)
        self.det.set_base(self.shr.grid(self.page.draw()))
        self.page.typed = 'p'
        self.assertIsNotNone(run(self.det, self.shr, self.page, t))

    def test_focus_ring(self):
        self.page.focus = True
        ev = run(self.det, self.shr, self.page, 1.0)
        self.assertTrue(ev and ev['act'], 'a focus ring was not seen')

    def test_dropdown(self):
        self.page.dropdown = True
        ev = run(self.det, self.shr, self.page, 1.0)
        self.assertTrue(ev and ev['nb'] > 40, 'a dropdown was not seen')

    def test_spreadsheet_cell_value(self):
        for t, (cell, v) in enumerate([((3, 5), '42'), ((6, 9), '7')]):
            self.page.cells[cell] = v
            ev = run(self.det, self.shr, self.page, 1.0 + t)
            self.assertTrue(ev and ev['base'], 'the cell value %r was not seen' % v)

    def test_scroll_is_big(self):
        self.page.scroll = 120
        ev = run(self.det, self.shr, self.page, 1.0)
        self.assertTrue(ev and ev['frac'] >= 0.02, 'a scroll was not a big change: %r' % (ev and ev['frac']))

    def test_nothing_changed(self):
        self.assertIsNone(run(self.det, self.shr, self.page, 1.0))


class SmallWindowTest(unittest.TestCase):
    def test_word_in_a_small_window(self):
        page = Page(900, 640, field=(200, 120, 300, 36))
        shr = Shrinker(page.w, page.h)
        det = cg.Detector(); det.set_base(shr.grid(page.draw())); det.feed(det.base, 0, page.w, page.h)
        page.typed = 'pizza'
        ev = run(det, shr, page, 1.0)
        shr.close()
        self.assertTrue(ev and ev['base'])


class CostTest(unittest.TestCase):
    def test_cost(self):
        page = Page(); shr = Shrinker(page.w, page.h); det = cg.Detector()
        a = shr.grid(page.draw()); det.set_base(a); det.feed(a, 0, page.w, page.h)
        page.typed = 'pizza'; b = shr.grid(page.draw())
        page.scroll = 200; c = shr.grid(page.draw())
        shr.close()
        def ms(g1, g2, n=20):
            t = time.perf_counter()
            for i in range(n):
                det.prev = g1; det.feed(g2, 10 + i, page.w, page.h)
            return (time.perf_counter() - t) * 1000 / n
        small, big = ms(a, b), ms(a, c)
        print('\n  detector: typed word %.1f ms, scroll %.1f ms per evaluation' % (small, big), file=sys.stderr)
        self.assertLess(small, 15)
        self.assertLess(big, 80)


if __name__ == '__main__':
    unittest.main(verbosity=2)
