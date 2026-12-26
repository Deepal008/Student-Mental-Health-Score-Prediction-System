/* MindCare AI: front-end logic */
'use strict';

const API_URL = 'https://student-mental-health-score-prediction-54qa.onrender.com';
const TIMEOUT_MS = 20000;
const COUNTRIES = ['Australia', 'Canada', 'France', 'Germany', 'India', 'Mexico', 'Turkey', 'UK', 'USA',
  'Argentina', 'Bangladesh', 'Brazil', 'China', 'Egypt', 'Indonesia', 'Italy', 'Japan', 'Malaysia', 'Nepal',
  'Netherlands', 'Nigeria', 'Pakistan', 'Philippines', 'Russia', 'Saudi Arabia', 'Singapore', 'South Africa',
  'South Korea', 'Spain', 'Sri Lanka', 'Sweden', 'Switzerland', 'Thailand', 'UAE', 'Vietnam', 'Other'];
/* Order and names match the API request body */
const FIELDS = ['age', 'gender', 'country', 'academic_level', 'most_used_platform', 'purpose_of_use',
  'avg_daily_usage_hours', 'daily_unlocks', 'study_hours', 'physical_activity_hours', 'sleep_hours_per_night', 'stress_level'];
const NUMERIC = ['age', 'avg_daily_usage_hours', 'daily_unlocks', 'study_hours', 'physical_activity_hours', 'sleep_hours_per_night'];
const INTEGERS = ['age', 'daily_unlocks'];

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const form = $('#predictForm');
const results = $('#results');
const steps = $$('.step', form);
const history = [];          // scores returned during this visit
const charts = {};
let currentStep = 0;
let busy = false;

/* ---------- Helpers ---------- */
const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } }
};

function toast(message, type = 'success') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  $('#toasts').append(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, type === 'error' ? 7000 : 3500);
}

const scrollToEl = el => el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/* ---------- Theme ---------- */
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  store.set('mindcare-theme', theme);
  if (!results.hidden) drawCharts();
}

/* ---------- Navigation and scrolling ---------- */
function initNavigation() {
  const burger = $('#burger');
  const menu = $('#navLinks');
  const setMenu = open => {
    menu.classList.toggle('open', open);
    burger.setAttribute('aria-expanded', open);
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };
  burger.addEventListener('click', () => setMenu(!menu.classList.contains('open')));
  menu.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });
  document.addEventListener('click', e => { if (!e.target.closest('.navbar')) setMenu(false); });
  $('#themeToggle').addEventListener('click', () =>
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
  $('#toTop').addEventListener('click', () => window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' }));

  const sections = $$('main section[id], footer[id]');
  const onScroll = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    $('.scroll-progress').style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
    $('#toTop').classList.toggle('show', scrollY > 500);
    let active = sections.filter(s => s.getBoundingClientRect().top <= innerHeight * .4).pop();
    if (scrollY >= max - 2) active = sections[sections.length - 1];
    $$('a', menu).forEach(a => a.classList.toggle('active', a.hash === `#${active?.id}`));
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

/* ---------- Custom dropdowns ---------- */
function buildSelect(wrapper) {
  const { name } = wrapper.dataset;
  const options = wrapper.dataset.options.split('|');
  wrapper.innerHTML = `
    <input type="hidden" name="${name}">
    <button type="button" class="select-btn empty" role="combobox" aria-haspopup="listbox" aria-expanded="false"
      aria-controls="${name}-list" aria-labelledby="${name}-label ${name}-value" aria-describedby="${name}-msg">
      <span id="${name}-value">Select an option</span></button>
    <ul class="menu" id="${name}-list" role="listbox">
      ${options.map((o, i) => `<li id="${name}-${i}" role="option" aria-selected="false">${o}</li>`).join('')}</ul>`;
  const input = $('input', wrapper);
  const button = $('button', wrapper);
  const items = $$('li', wrapper);
  let focused = 0;

  const highlight = i => {
    focused = (i + items.length) % items.length;
    items.forEach((li, n) => li.classList.toggle('focus', n === focused));
    button.setAttribute('aria-activedescendant', items[focused].id);
    items[focused].scrollIntoView({ block: 'nearest' });
  };
  const toggle = open => {
    wrapper.classList.toggle('open', open);
    button.setAttribute('aria-expanded', open);
    if (open) highlight(Math.max(0, options.indexOf(input.value)));
    else button.removeAttribute('aria-activedescendant');
  };
  const choose = value => {
    input.value = value;
    $('span', button).textContent = value || 'Select an option';
    button.classList.toggle('empty', !value);
    items.forEach(li => li.setAttribute('aria-selected', li.textContent === value));
  };

  button.addEventListener('click', () => toggle(!wrapper.classList.contains('open')));
  items.forEach(li => li.addEventListener('click', () => {
    choose(li.textContent); toggle(false); button.focus(); validateField(name);
  }));
  button.addEventListener('keydown', e => {
    const open = wrapper.classList.contains('open');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) toggle(true); else highlight(focused + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (open && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault(); items[focused].click();
    } else if (e.key === 'Escape' || e.key === 'Tab') toggle(false);
  });
  document.addEventListener('click', e => { if (!wrapper.contains(e.target)) toggle(false); });
  wrapper.reset = () => { choose(''); toggle(false); };
}

/* ---------- Searchable country list ---------- */
function initCountry() {
  const input = $('#country');
  const wrapper = input.parentElement;
  const list = $('#country-list');
  let matches = [];
  let focused = -1;

  const close = () => {
    wrapper.classList.remove('open');
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };
  const render = () => {
    const query = input.value.trim().toLowerCase();
    matches = COUNTRIES.filter(c => c.toLowerCase().includes(query));
    focused = -1;
    list.innerHTML = matches.map((c, i) => `<li id="country-${i}" role="option" aria-selected="false">${c}</li>`).join('');
    wrapper.classList.toggle('open', matches.length > 0);
    input.setAttribute('aria-expanded', matches.length > 0);
  };
  const choose = value => { input.value = value; close(); validateField('country'); };

  input.addEventListener('focus', render);
  input.addEventListener('input', render);
  input.addEventListener('blur', () => { close(); validateField('country'); });
  list.addEventListener('mousedown', e => e.preventDefault());   // keep focus while picking
  list.addEventListener('click', e => { const li = e.target.closest('li'); if (li) choose(li.textContent); });
  input.addEventListener('keydown', e => {
    const open = wrapper.classList.contains('open');
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && matches.length) {
      e.preventDefault();
      if (!open) render();
      focused = (focused + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
      [...list.children].forEach((li, i) => li.classList.toggle('focus', i === focused));
      input.setAttribute('aria-activedescendant', `country-${focused}`);
      list.children[focused].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && open && focused >= 0) {
      e.preventDefault(); choose(matches[focused]);
    } else if (e.key === 'Escape') close();
  });
}

/* ---------- Validation ---------- */
const getValue = name => {
  const el = form.elements[name];
  return (el.value || '').trim();
};

function fieldError(name) {
  const el = form.elements[name];
  if (el.validity?.badInput) return 'Please enter a valid number.';
  const value = getValue(name);
  if (!value) return NUMERIC.includes(name) || name === 'country' ? 'This field is required.' : 'Please choose an option.';
  if (name === 'country' && !/^\p{L}[\p{L}\s.'()-]{1,55}$/u.test(value)) return 'Please enter a valid country name.';
  if (!NUMERIC.includes(name)) return '';
  const number = Number(value);
  const min = Number(el.min);
  const max = el.max === '' ? Infinity : Number(el.max);
  if (!Number.isFinite(number)) return 'Please enter a valid number.';
  if (number < min || number > max) return max === Infinity ? `Must be ${min} or more.` : `Must be between ${min} and ${max}.`;
  if (INTEGERS.includes(name) && !Number.isInteger(number)) return 'Please enter a whole number.';
  return '';
}

function showError(name, message) {
  const field = $(`[data-field="${name}"]`, form);
  field.classList.toggle('invalid', Boolean(message));
  $('.msg', field).textContent = message;
  const control = $('input:not([type=hidden]), button', field);
  control.setAttribute('aria-invalid', Boolean(message));
}

function validateField(name) {
  const message = fieldError(name);
  showError(name, message);
  return !message;
}

/* Validates one step; focuses the first invalid control */
function validateStep(index) {
  const invalid = $$('[data-field]', steps[index]).filter(f => !validateField(f.dataset.field));
  if (invalid.length) $('input:not([type=hidden]), button', invalid[0]).focus();
  return invalid.length === 0;
}

/* ---------- Multi-step form ---------- */
function goToStep(index, focus = true) {
  currentStep = index;
  steps.forEach((s, i) => s.classList.toggle('active', i === index));
  $$('.steps li', form).forEach((li, i) => {
    li.classList.toggle('active', i === index);
    li.classList.toggle('done', i < index);
    if (i === index) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
  });
  $('#barFill').style.width = `${(index + 1) / steps.length * 100}%`;
  $('.bar', form).setAttribute('aria-valuenow', index + 1);
  $('#prevBtn').hidden = index === 0;
  $('#nextBtn').hidden = index === steps.length - 1;
  $('#submitBtn').hidden = index !== steps.length - 1;
  $('#formError').hidden = true;
  if (focus) $('h3', steps[index]).focus({ preventScroll: true });
}

const nextStep = () => { if (validateStep(currentStep)) goToStep(currentStep + 1); };

function resetForm() {
  form.reset();
  $$('.select', form).forEach(s => s.reset());
  FIELDS.forEach(name => showError(name, ''));
}

/* ---------- API ---------- */
const buildPayload = () => Object.fromEntries(
  FIELDS.map(name => [name, NUMERIC.includes(name) ? Number(getValue(name)) : getValue(name)]));

class ApiError extends Error {
  constructor(message, details = []) { super(message); this.details = details; }
}

async function requestPrediction(payload) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    const data = await response.json().catch(() => null);
    if (response.status === 422) {
      const details = Array.isArray(data?.detail) ? data.detail : [];
      throw new ApiError('The server rejected some of your input (422).', details);
    }
    if (response.status >= 500) throw new ApiError(`The server hit an error (${response.status}). Check the FastAPI terminal for details.`);
    if (!response.ok) throw new ApiError(`Request failed with status ${response.status}.`);
    const score = data?.predicted_mental_health_score;
    if (typeof score !== 'number' || !Number.isFinite(score)) {
      throw new ApiError('The server replied, but without a numeric predicted_mental_health_score.');
    }
    return score;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error.name === 'AbortError') throw new ApiError('The server took too long to respond. Please try again.');
    throw new ApiError('Cannot reach the prediction server. Make sure FastAPI is running at 127.0.0.1:8000 and that it allows requests from this page (CORS).');
  } finally {
    clearTimeout(timer);
  }
}

/* Shows the error; for 422, marks the fields and returns to the first affected step */
function handleError(error) {
  const lines = [];
  let firstStep = steps.length;
  (error.details || []).forEach(({ loc = [], msg = 'Invalid value' }) => {
    const name = loc[loc.length - 1];
    lines.push(`${name}: ${msg}`);
    if (FIELDS.includes(name)) {
      showError(name, msg);
      firstStep = Math.min(firstStep, Number($(`[data-field="${name}"]`, form).closest('.step').dataset.step));
    }
  });
  if (firstStep < steps.length) goToStep(firstStep);
  const box = $('#formError');
  box.textContent = [error.message, ...lines].join(' ');
  box.hidden = false;
  toast(error.message, 'error');
}

function setLoading(loading) {
  busy = loading;
  const button = $('#submitBtn');
  button.disabled = loading;
  $('#prevBtn').disabled = loading;
  button.classList.toggle('loading', loading);
  $('.btn-text', button).textContent = loading ? 'Analyzing…' : 'Analyze My Mental Health';
  form.setAttribute('aria-busy', loading);
}

async function handleSubmit(event) {
  event.preventDefault();
  if (busy) return;
  if (currentStep < steps.length - 1) { nextStep(); return; }   // Enter key on earlier steps
  for (let i = 0; i < steps.length; i++) {
    if ($$('[data-field]', steps[i]).some(f => fieldError(f.dataset.field))) {
      goToStep(i, false); validateStep(i); return;
    }
  }
  $('#formError').hidden = true;
  const payload = buildPayload();
  setLoading(true);
  try {
    const score = await requestPrediction(payload);
    showResults(score, payload);
    toast('Your prediction is ready.');
  } catch (error) {
    handleError(error);
  } finally {
    setLoading(false);
  }
}

/* ---------- Results ---------- */
function animateCounter(el, target) {
  if (reducedMotion) { el.textContent = target.toFixed(2); return; }
  const start = performance.now();
  const tick = now => {
    const t = Math.min((now - start) / 1800, 1);
    el.textContent = (target * (1 - Math.pow(1 - t, 3))).toFixed(2);
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function drawCharts() {
  if (!window.Chart) { $('.charts').hidden = true; return; }
  const last = history[history.length - 1];
  const text = cssVar('--muted');
  const grid = cssVar('--border');
  const base = () => ({
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: {
      x: { ticks: { color: text }, grid: { display: false } },
      y: { beginAtZero: true, ticks: { color: text }, grid: { color: grid } }
    }
  });
  const bar = (canvas, labels, data) => new Chart($(canvas), {
    type: 'bar',
    data: { labels, datasets: [{ data, backgroundColor: ['#6C63FF', '#00C9A7'], borderRadius: 8, maxBarThickness: 40 }] },
    options: base()
  });
  Object.values(charts).forEach(chart => chart.destroy());
  const p = last.payload;
  charts.hours = bar('#hoursChart', ['Social', 'Study', 'Activity', 'Sleep'],
    [p.avg_daily_usage_hours, p.study_hours, p.physical_activity_hours, p.sleep_hours_per_night]);
  charts.history = bar('#historyChart', history.map((_, i) => `#${i + 1}`), history.map(h => h.score));
}

function showResults(score, payload) {
  history.push({ score, payload });
  form.hidden = true;
  results.hidden = false;
  $('#rawScore').textContent = `Value returned by the model: ${score}`;
  const ring = $('#ring');          // the ring marks completion, not a percentage
  ring.classList.remove('run');
  void ring.getBoundingClientRect();
  ring.classList.add('run');
  animateCounter($('#score'), score);
  drawCharts();
  if (window.gsap && !reducedMotion) {
    gsap.from($$('.charts figure, .disclaimer, .results .btn-row'), { y: 24, opacity: 0, duration: .6, stagger: .12, delay: .4, clearProps: 'all' });
  }
  $('#resultsTitle').focus({ preventScroll: true });
  scrollToEl(results);
}

function showForm(reset) {
  results.hidden = true;
  form.hidden = false;
  if (reset) resetForm();
  goToStep(0);
  scrollToEl(form);
}

/* ---------- Hero particles ---------- */
function initParticles() {
  const canvas = $('#particles');
  const ctx = canvas.getContext('2d');
  if (!ctx || reducedMotion) return;
  let dots = [];
  let visible = true;
  let frame = 0;
  const resize = () => {
    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;
    dots = Array.from({ length: Math.min(60, Math.floor(canvas.width / 22)) }, (_, i) => ({
      x: Math.random() * canvas.width, y: Math.random() * canvas.height,
      r: Math.random() * 2 + .8, v: Math.random() * .35 + .1, color: i % 2 ? '#6C63FF' : '#00C9A7'
    }));
  };
  const draw = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    dots.forEach(d => {
      d.y = d.y < -5 ? canvas.height + 5 : d.y - d.v;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fillStyle = ctx.shadowColor = d.color;
      ctx.shadowBlur = 8;
      ctx.fill();
    });
    frame = visible ? requestAnimationFrame(draw) : 0;
  };
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !frame) frame = requestAnimationFrame(draw);
  }).observe(canvas);
  addEventListener('resize', resize);
  resize();
}

/* ---------- Optional libraries (the app still works if a CDN fails) ---------- */
function initLibraries() {
  window.lucide?.createIcons();
  if (window.AOS && !reducedMotion) AOS.init({ duration: 700, once: true, offset: 60 });
  else $$('[data-aos]').forEach(el => el.removeAttribute('data-aos'));
  if (window.gsap && !reducedMotion) {
    gsap.from('.hero-in', { y: 30, opacity: 0, duration: .9, stagger: .12, ease: 'power3.out', clearProps: 'all' });
  }
}

/* ---------- Start ---------- */
function init() {
  setTheme(store.get('mindcare-theme') || 'dark');
  $('#year').textContent = new Date().getFullYear();
  $$('.select', form).forEach(buildSelect);
  initCountry();
  initNavigation();
  initParticles();
  initLibraries();

  $('#nextBtn').addEventListener('click', nextStep);
  $('#prevBtn').addEventListener('click', () => goToStep(currentStep - 1));
  $('#againBtn').addEventListener('click', () => showForm(true));
  $('#backBtn').addEventListener('click', () => showForm(false));
  form.addEventListener('submit', handleSubmit);
  form.addEventListener('keydown', e => {      // Enter advances instead of doing nothing
    if (e.key === 'Enter' && !e.defaultPrevented && e.target.matches('input') && currentStep < steps.length - 1) {
      e.preventDefault(); nextStep();
    }
  });
  /* Re-check a field as the user corrects it */
  ['input', 'change'].forEach(type => form.addEventListener(type, e => {
    const field = e.target.closest('[data-field]');
    if (field && (field.classList.contains('invalid') || type === 'change')) {
      if (e.target.name !== 'country') validateField(field.dataset.field);
    }
  }));
}

init();
