// Small enhancements. The site works without this file.
(function () {
  'use strict';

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

  // Name the nearest workflow under the pointer on the overview strip.
  var frame = document.querySelector('.strip-frame');
  var tip = frame && frame.querySelector('.strip-tip');
  if (frame && tip) {
    var current = null;

    var visibleSvg = function () {
      var all = frame.querySelectorAll('.strip-svg');
      for (var i = 0; i < all.length; i += 1) {
        if (all[i].getBoundingClientRect().width > 0) return all[i];
      }
      return null;
    };

    var nearest = function (event) {
      var svg = visibleSvg();
      if (!svg) return null;
      var rect = svg.getBoundingClientRect();
      var x = ((event.clientX - rect.left) / rect.width) * 100;
      var best = null;
      var gap = Infinity;
      svg.querySelectorAll('.strip-tick').forEach(function (tick) {
        var d = Math.abs(Number(tick.getAttribute('data-x')) - x);
        if (d < gap) {
          gap = d;
          best = tick;
        }
      });
      return gap <= 6 ? best : null;
    };

    var show = function (tick) {
      if (current) current.classList.remove('is-on');
      current = tick;
      if (!tick) {
        tip.hidden = true;
        return;
      }
      tick.classList.add('is-on');
      tip.textContent = tick.getAttribute('data-name') + ' (' + tick.getAttribute('data-stage') + ')';
      tip.setAttribute('href', tick.getAttribute('href'));
      tip.hidden = false;
      // Center the label on the line, but keep all of it inside the frame.
      var width = frame.clientWidth;
      var half = tip.offsetWidth / 2;
      var x = (Number(tick.getAttribute('data-x')) / 100) * width;
      tip.style.left = Math.min(width - half, Math.max(half, x)) + 'px';
    };

    frame.addEventListener('pointermove', function (event) {
      if (event.pointerType === 'mouse') show(nearest(event));
    });
    frame.addEventListener('pointerleave', function (event) {
      if (event.pointerType === 'mouse') show(null);
    });
    frame.addEventListener('click', function (event) {
      if (event.target.closest('.strip-stage, .strip-tip')) return;
      var tick = nearest(event);
      if (!tick) return;
      event.preventDefault();
      if (window.matchMedia('(hover: hover)').matches) {
        location.hash = tick.getAttribute('href').split('#')[1];
      } else {
        show(tick);
      }
    });
  }
})();
