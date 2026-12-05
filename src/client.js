// Small enhancements. The site works without this file.
(function () {
  'use strict';

  // ---- Lens arithmetic --------------------------------------------------------
  //
  // The lens spreads positions out from a focus, like a magnifying glass laid on
  // the strip. It reaches `left` and `right` of the focus. The two rims stay
  // where they are, and so does everything beyond them, so the lens changes the
  // picture only under the glass. `power` is the magnification at the focus: 1
  // is no lens. The order of positions is always kept.

  function warp(x, focus, left, right, power) {
    var d = x - focus;
    var reach = d < 0 ? left : right;
    var a = Math.abs(d);
    if (!(power > 1) || !(reach > 0) || a >= reach) return x;
    var t = a / reach;
    return focus + (d < 0 ? -1 : 1) * reach * ((power * t) / ((power - 1) * t + 1));
  }

  // Where a drawn point came from: warp, undone.
  function unwarp(x, focus, left, right, power) {
    var d = x - focus;
    var reach = d < 0 ? left : right;
    var a = Math.abs(d);
    if (!(power > 1) || !(reach > 0) || a >= reach) return x;
    var b = a / reach;
    return focus + (d < 0 ? -1 : 1) * reach * (b / (power - (power - 1) * b));
  }

  // How much the lens magnifies at x: `power` at the focus, less toward the
  // rims, and 1 outside the glass.
  function stretch(x, focus, left, right, power) {
    var d = x - focus;
    var reach = d < 0 ? left : right;
    var a = Math.abs(d);
    if (!(power > 1) || !(reach > 0) || a >= reach) return 1;
    var q = (power - 1) * (a / reach) + 1;
    return power / (q * q);
  }

  if (typeof document === 'undefined') {
    // Loaded by the tests, outside a browser: hand over the arithmetic and stop.
    globalThis.stripLens = { warp: warp, unwarp: unwarp, stretch: stretch };
    return;
  }

  // ---- Entries ----------------------------------------------------------------

  // Open an entry's evidence when the address points at it.
  function openTarget() {
    var id = decodeURIComponent(location.hash.slice(1));
    if (!id) return;
    var el = document.getElementById(id);
    if (!el || !el.classList.contains('wf')) return;
    var more = el.querySelector('details');
    if (more) more.open = true;
  }
  window.addEventListener('hashchange', openTarget);
  openTarget();

  // One button to open or close every entry's evidence.
  var toggle = document.querySelector('.toggle-all');
  if (toggle) {
    toggle.hidden = false;
    toggle.setAttribute('aria-pressed', 'false');
    toggle.addEventListener('click', function () {
      var open = toggle.getAttribute('aria-pressed') !== 'true';
      document.querySelectorAll('.wf-more').forEach(function (d) {
        d.open = open;
      });
      toggle.setAttribute('aria-pressed', String(open));
      toggle.textContent = open ? 'Close all evidence' : 'Open all evidence';
    });
  }

  // ---- The overview strip: names on hover, and the lens -----------------------

  var stripFrame = document.querySelector('.strip-frame');
  if (stripFrame) overview(stripFrame, document.querySelector('.lens'));

  function overview(frame, box) {
    var REACH = 16; // how far the glass reaches each side of the focus, in positions out of 100
    var POWER = 4; // magnification at the focus

    var num = function (el, name) {
      return Number(el.getAttribute(name));
    };
    var set = function (el, name, value) {
      el.setAttribute(name, value);
    };
    var tenth = function (n) {
      return Math.round(n * 10) / 10;
    };
    var listOf = function (nodes, fn) {
      return Array.prototype.map.call(nodes, fn);
    };

    // Each drawing (wide and narrow), with the coordinates it was built with.
    var views = listOf(frame.querySelectorAll('.strip-svg'), function (svg) {
      var plot = svg.getAttribute('data-plot').split(' ').map(Number);
      var path = svg.querySelector('.strip-area');
      return {
        svg: svg,
        w: svg.viewBox.baseVal.width,
        h: svg.viewBox.baseVal.height,
        x0: plot[0],
        x1: plot[1],
        top: plot[2],
        base: plot[3],
        grip: plot[4], // the bottom of the band the handle hangs in
        path: path,
        points: path
          .getAttribute('d')
          .replace(/[MLZ]/g, ' ')
          .trim()
          .split(/\s+/)
          .map(function (pair) {
            var xy = pair.split(',');
            return { x: Number(xy[0]), y: xy[1] };
          }),
        ticks: listOf(svg.querySelectorAll('.strip-tick'), function (a) {
          var line = a.querySelector('line');
          return { a: a, line: line, dot: a.querySelector('.strip-dot'), x: num(line, 'x1'), at: num(line, 'x1'), width: num(line, 'stroke-width') };
        }),
        stops: listOf(svg.querySelectorAll('stop'), function (el) {
          return { el: el, at: parseFloat(el.getAttribute('offset')) / 100 };
        }),
        // A stage boundary can be half under the glass. The piece under it moves
        // with the lens; a second piece, made here, stays put above the glass.
        bounds: listOf(svg.querySelectorAll('.strip-bound'), function (el) {
          var above = el.cloneNode(false);
          set(above, 'y2', el.getAttribute('y1'));
          el.parentNode.appendChild(above);
          return { el: el, above: above, x: num(el, 'x1') };
        }),
        lens: svg.querySelector('.strip-lens'),
        glass: svg.querySelector('.strip-glass'),
        knobs: listOf(svg.querySelectorAll('.strip-handle circle'), function (el) {
          return el;
        })
      };
    });

    var visible = function () {
      for (var i = 0; i < views.length; i += 1) {
        if (views[i].svg.getBoundingClientRect().width > 0) return views[i];
      }
      return null;
    };

    // The pointer, in the drawing's own units.
    var where = function (view, event) {
      var rect = view.svg.getBoundingClientRect();
      return { x: ((event.clientX - rect.left) / rect.width) * view.w, y: ((event.clientY - rect.top) / rect.height) * view.h, perPixel: view.w / rect.width };
    };

    // ---- Names on hover (mouse only) ----

    var tip = frame.querySelector('.strip-tip');
    var named = null;

    var name = function (view, tick) {
      if (named) named.a.classList.remove('is-on');
      named = tick;
      if (!tip) return;
      if (!tick) {
        tip.hidden = true;
        return;
      }
      tick.a.classList.add('is-on');
      tip.textContent = tick.a.getAttribute('data-name') + ' (' + tick.a.getAttribute('data-stage') + ')';
      tip.setAttribute('href', tick.a.getAttribute('href'));
      tip.hidden = false;
      // Center the label on the line, but keep all of it inside the frame.
      var width = frame.clientWidth;
      var half = tip.offsetWidth / 2;
      tip.style.left = Math.min(width - half, Math.max(half, (tick.at / view.w) * width)) + 'px';
    };

    // The line drawn nearest to x, if one is within `slack`.
    var lineNear = function (view, x, slack) {
      var best = null;
      var gap = slack;
      view.ticks.forEach(function (tick) {
        var d = Math.abs(tick.at - x);
        if (d <= gap) {
          gap = d;
          best = tick;
        }
      });
      return best;
    };

    frame.addEventListener('pointerleave', function (event) {
      if (event.pointerType === 'mouse') name(null, null);
    });

    // ---- The lens ----

    var order = views.length
      ? views[0].ticks.map(function (tick) {
          var href = tick.a.getAttribute('href');
          return { pos: num(tick.a, 'data-pos'), name: tick.a.getAttribute('data-name'), stage: tick.a.getAttribute('data-stage'), href: href, id: href.split('#')[1] };
        })
      : [];
    var lensed = Boolean(box) && order.length > 0;

    var slider = lensed && box.querySelector('.lens-slider');
    var hint = lensed && box.querySelector('.lens-hint');
    var card = lensed && box.querySelector('.lens-card');
    var steps = lensed ? box.querySelectorAll('.lens-step') : [];
    var part = function (cls) {
      return box.querySelector(cls);
    };

    var on = false; // is the lens over the strip?
    var power = 1; // its magnification now; eases between 1 and POWER
    var focus = 100; // where it is centered now, 0 to 100
    var goal = 100; // where it is heading
    var index = order.length - 1; // the workflow in focus
    var floor = 0; // the room kept for the card: it grows with the longest call shown, and never shrinks
    var frameId = 0;
    var last = 0;
    var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var drag = null;
    var byPointer = false; // is the slider being given the focus by a press, not by the keyboard?

    var clamp = function (n, low, high) {
      return Math.max(low, Math.min(high, n));
    };

    // The lens in one drawing's units: its focus and how far it reaches each way.
    var glassOf = function (view) {
      var span = view.x1 - view.x0;
      var f = view.x0 + (focus / 100) * span;
      var reach = (REACH / 100) * span;
      return { f: f, left: Math.min(reach, f - view.x0), right: Math.min(reach, view.x1 - f), span: span };
    };

    var posAt = function (view, x) {
      return clamp(((x - view.x0) / (view.x1 - view.x0)) * 100, 0, 100);
    };

    var nearestTo = function (pos) {
      var best = 0;
      for (var i = 1; i < order.length; i += 1) {
        if (Math.abs(order[i].pos - pos) < Math.abs(order[best].pos - pos)) best = i;
      }
      return best;
    };

    // Redraw both drawings for the lens as it is now.
    var paint = function () {
      views.forEach(function (view) {
        var g = glassOf(view);
        var map = function (x) {
          return warp(x, g.f, g.left, g.right, power);
        };
        view.ticks.forEach(function (tick, i) {
          var x = tenth(map(tick.x));
          tick.at = x;
          set(tick.line, 'x1', x);
          set(tick.line, 'x2', x);
          if (tick.dot) set(tick.dot, 'cx', x);
          // Lines thicken where the lens spreads them and thin where it packs them.
          set(tick.line, 'stroke-width', tenth(tick.width * clamp(Math.sqrt(stretch(tick.x, g.f, g.left, g.right, power)), 0.55, 1.6)));
          set(tick.a, 'data-x', tenth((x / view.w) * 100));
          tick.a.classList.toggle('is-focus', on && i === index);
        });
        set(
          view.path,
          'd',
          'M' +
            view.points
              .map(function (p) {
                return tenth(map(p.x)) + ',' + p.y;
              })
              .join(' L') +
            ' Z'
        );
        view.stops.forEach(function (stop) {
          set(stop.el, 'offset', (((map(view.x0 + stop.at * g.span) - view.x0) / g.span) * 100).toFixed(2) + '%');
        });
        // The glass is as tall as the curve under it, with a little air above.
        var crest = view.base;
        view.points.forEach(function (p) {
          if (p.x >= g.f - g.left && p.x <= g.f + g.right) crest = Math.min(crest, Number(p.y));
        });
        var glassTop = Math.max(view.top - 6, Math.min(crest - 9, view.base - 0.36 * (view.base - view.top)));
        view.bounds.forEach(function (bound) {
          var under = power > 1 && bound.x > g.f - g.left && bound.x < g.f + g.right;
          var x = tenth(map(bound.x));
          var split = under ? tenth(Math.max(view.top, glassTop)) : view.top;
          set(bound.el, 'x1', x);
          set(bound.el, 'x2', x);
          set(bound.el, 'y1', split);
          set(bound.above, 'y2', split);
        });
        set(view.glass, 'x', tenth(g.f - g.left));
        set(view.glass, 'width', tenth(g.left + g.right));
        set(view.glass, 'y', tenth(glassTop));
        set(view.glass, 'height', tenth(view.base - glassTop));
        set(view.lens, 'opacity', ((power - 1) / (POWER - 1)).toFixed(2));
        view.knobs.forEach(function (knob) {
          set(knob, 'cx', tenth(g.f));
        });
      });
    };

    // Ease the lens toward where it should be, one frame at a time.
    var step = function (now) {
      frameId = 0;
      var target = on ? POWER : 1;
      var ease = still ? 1 : 1 - Math.exp(-clamp(now - last, 0, 64) / 60);
      last = now;
      power = Math.abs(target - power) < 0.02 ? target : power + (target - power) * ease;
      focus = Math.abs(goal - focus) < 0.05 ? goal : focus + (goal - focus) * ease;
      paint();
      if (power !== target || focus !== goal) frameId = window.requestAnimationFrame(step);
      else if (!on) frame.classList.remove('is-lensing');
    };

    var redraw = function () {
      if (frameId) return;
      last = window.performance.now();
      frameId = window.requestAnimationFrame(step);
    };

    // Send the lens to a position: at once while it is being dragged, gliding otherwise.
    var aim = function (pos, glide) {
      goal = clamp(pos, 0, 100);
      if (!glide || still) focus = goal;
      redraw();
    };

    // Fill the card from the workflow's entry in the list below, sources and all.
    var fill = function () {
      var w = order[index];
      var entry = document.getElementById(w.id);
      var place = index + 1 + ' of ' + order.length;
      var stage = part('.lens-stage');
      var verdict = part('.lens-verdict');
      part('.lens-count').textContent = place;
      part('.lens-name').textContent = w.name;
      part('.lens-link').setAttribute('href', w.href);
      stage.textContent = '';
      verdict.textContent = '';
      if (entry) {
        var glyph = entry.querySelector('.wf-node .glyph');
        var call = entry.querySelector('.wf-verdict');
        var style = window.getComputedStyle(entry);
        if (glyph) stage.appendChild(glyph.cloneNode(true));
        if (call) {
          Array.prototype.forEach.call(call.childNodes, function (node) {
            verdict.appendChild(node.cloneNode(true));
          });
        }
        ['--c0', '--wg', '--wd'].forEach(function (key) {
          card.style.setProperty(key, style.getPropertyValue(key));
        });
      }
      stage.appendChild(document.createTextNode(w.stage));
      set(steps[0], 'aria-disabled', String(index === 0));
      set(steps[1], 'aria-disabled', String(index === order.length - 1));
      set(slider, 'aria-valuetext', w.name + ', ' + w.stage + ', ' + place);
      // Keep room for the longest call shown so far, so the page below does
      // not jump about while the lens moves from one workflow to the next.
      if (box.offsetHeight > floor) {
        floor = box.offsetHeight;
        box.style.minHeight = floor + 'px';
      }
    };

    var open = function () {
      if (on) return;
      on = true;
      frame.classList.add('is-lensing');
      hint.hidden = true;
      card.hidden = false;
      fill();
      redraw();
    };

    var close = function () {
      if (!on) return;
      on = false;
      card.hidden = true;
      hint.hidden = false;
      floor = 0;
      box.style.minHeight = '';
      redraw();
    };

    // Put one workflow in focus and center the lens on it.
    var choose = function (i, glide) {
      index = clamp(i, 0, order.length - 1);
      slider.value = index + 1;
      fill();
      aim(order[index].pos, glide);
    };

    // Move the lens freely, as a drag does; the nearest workflow is in focus.
    var scrub = function (pos) {
      aim(pos, false);
      var i = nearestTo(goal);
      if (i === index) return;
      index = i;
      slider.value = i + 1;
      fill();
    };

    var endDrag = function () {
      if (!drag) return;
      if (drag.live) choose(index, true); // settle on the workflow in focus
      drag = null;
      frame.classList.remove('is-dragging');
    };

    if (lensed) {
      box.hidden = false;
      frame.classList.add('has-lens');

      // The range input is the keyboard and screen-reader control: one step per workflow.
      slider.addEventListener('input', function () {
        open();
        choose(Number(slider.value) - 1, true);
      });
      slider.addEventListener('keydown', function (event) {
        frame.classList.add('is-keyboard');
        // The first key press brings the lens up where it stands; later ones move it.
        if (!on && /^(Arrow|Home$|End$|Page)/.test(event.key)) {
          event.preventDefault();
          open();
          choose(index, true);
        }
      });
      // The handle wears a focus ring for the keyboard, not after a press.
      slider.addEventListener('focus', function () {
        frame.classList.toggle('is-keyboard', !byPointer);
      });
      slider.addEventListener('blur', function () {
        frame.classList.remove('is-keyboard');
      });

      box.addEventListener('click', function (event) {
        var button = event.target.closest('.lens-step');
        if (button) {
          if (button.getAttribute('aria-disabled') !== 'true') choose(index + num(button, 'data-step'), true);
          return;
        }
        if (event.target.closest('.lens-close')) {
          close();
          holdFocus();
        }
      });
      box.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && on) {
          event.preventDefault();
          close();
          slider.focus();
        }
      });

      window.addEventListener('resize', function () {
        floor = 0;
        box.style.minHeight = '';
      });
    }

    // Keep receiving a pointer's moves when it leaves the strip. A browser may
    // refuse (the pointer is already up): the lens works without it.
    var capture = function (pointerId) {
      try {
        frame.setPointerCapture(pointerId);
      } catch (error) {
        // carry on without capture
      }
    };

    // After a press, arrow keys should carry on from there, so the slider takes
    // the keyboard's focus, without the ring a keyboard user would get.
    var holdFocus = function () {
      byPointer = true;
      frame.classList.remove('is-keyboard');
      slider.focus({ preventScroll: true });
      byPointer = false;
    };

    // A press on the plot: pick the workflow nearest to what was pressed, as drawn.
    var tap = function (view, point) {
      var g = glassOf(view);
      open();
      choose(nearestTo(posAt(view, unwarp(point.x, g.f, g.left, g.right, power))), true);
    };

    frame.addEventListener('pointerdown', function (event) {
      if (!lensed || event.button || event.isPrimary === false) return;
      if (event.target.closest('.strip-stage, .strip-tip')) return;
      var view = visible();
      if (!view) return;
      var point = where(view, event);
      if (point.y > view.grip) return; // the stage names below are links, not part of the plot
      var g = glassOf(view);
      drag = {
        id: event.pointerId,
        view: view,
        startX: event.clientX,
        start: point,
        inGlass: on && point.x >= g.f - g.left && point.x <= g.f + g.right,
        touch: event.pointerType === 'touch',
        from: 0,
        live: false
      };
      if (drag.touch) return; // a finger may be scrolling the page: wait and see
      event.preventDefault();
      capture(event.pointerId);
      frame.classList.add('is-dragging');
      name(null, null);
      tap(view, point);
      drag.from = goal;
      holdFocus();
    });

    frame.addEventListener('pointermove', function (event) {
      if (drag && event.pointerId === drag.id) {
        var moved = event.clientX - drag.startX;
        if (!drag.live) {
          if (Math.abs(moved) < (drag.touch ? 6 : 3)) return;
          drag.live = true;
          if (drag.touch) {
            // A sideways drag: the lens follows the finger. Inside the glass it
            // moves from where it is; anywhere else it comes to the finger first.
            capture(event.pointerId);
            frame.classList.add('is-dragging');
            drag.from = drag.inGlass ? goal : posAt(drag.view, drag.start.x);
            open();
          }
        }
        scrub(drag.from + ((moved * drag.start.perPixel) / (drag.view.x1 - drag.view.x0)) * 100);
        return;
      }
      if (event.pointerType !== 'mouse') return;
      var view = visible();
      if (!view) return;
      var point = where(view, event);
      name(view, point.y > view.base ? null : lineNear(view, point.x, view.w * 0.06));
    });

    frame.addEventListener('pointerup', function (event) {
      if (!drag || event.pointerId !== drag.id) return;
      if (drag.touch && !drag.live) tap(drag.view, drag.start); // a tap, not a scroll
      if (drag.touch) holdFocus();
      endDrag();
    });
    // Each line is a link, and a press would hand it the keyboard's focus. With
    // the lens, the slider keeps the focus instead.
    frame.addEventListener('mousedown', function (event) {
      if (lensed && !event.target.closest('.strip-stage, .strip-tip')) event.preventDefault();
    });
    frame.addEventListener('pointercancel', function (event) {
      if (drag && event.pointerId === drag.id) endDrag();
    });
    // A finger is captured by whatever it first touched. Taking the capture over
    // makes that element report a loss, which is not the end of the drag: only
    // the strip itself losing the pointer is.
    frame.addEventListener('lostpointercapture', function (event) {
      if (event.target === frame) endDrag();
    });

    // With the lens, a press on a line selects it; the card links to the entry.
    frame.addEventListener('click', function (event) {
      var plain = !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
      if (lensed && plain && event.target.closest('.strip-tick')) event.preventDefault();
    });
    frame.addEventListener('dragstart', function (event) {
      if (lensed) event.preventDefault();
    });
  }
})();
