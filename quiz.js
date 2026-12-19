(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const form = document.querySelector('form');
  const startButton = form.querySelector('button');
  const nameInput = byId('name');
  const emailInput = byId('email');
  const emailStatus = byId('email-status');
  const completedMessage = 'This quiz has already been completed with this email.';
  const options = byId('options');
  const feedback = byId('feedback');
  const duration = 20000;
  const letters = 'ABCD';
  const answers = [];
  const track = document.querySelector('.track');
  let player;
  let completedEmail;
  let checkFailed = false;
  let deadline;
  let active = false;
  let frame;
  let timeout;
  let submission;

  for (const question of questions) track.append(document.createElement('i'));

  function validate() {
    const completed = emailInput.value.trim().toLowerCase() === completedEmail;
    startButton.hidden = completed;
    startButton.disabled = emailInput.disabled || !!player || completed || !nameInput.value.trim() || !emailInput.validity.valid;
    emailInput.setAttribute('aria-invalid', String(completed));
    emailStatus.textContent = completed ? completedMessage : checkFailed ? 'Couldn’t check this email. Please try again.' : '';
  }

  emailInput.addEventListener('input', () => { checkFailed = false; });
  form.addEventListener('input', validate);
  form.addEventListener('change', validate);
  window.addEventListener('pageshow', validate);
  validate();

  form.addEventListener('submit', async event => {
    event.preventDefault();
    validate();
    if (startButton.disabled) return;
    const email = emailInput.value.trim();
    if (SUBMISSION_URL) {
      checkFailed = false;
      nameInput.disabled = emailInput.disabled = startButton.disabled = true;
      emailStatus.textContent = '';
      byId('start-label').textContent = 'Checking email…';
      try {
        const result = await post({ action: 'checkEmail', email });
        if (result.ok !== true || typeof result.completed !== 'boolean') throw new Error('Check failed');
        if (result.completed) {
          completedEmail = email.toLowerCase();
          return;
        }
      } catch {
        checkFailed = true;
        return;
      } finally {
        nameInput.disabled = emailInput.disabled = false;
        byId('start-label').textContent = 'Start quiz';
        validate();
      }
    }
    player = { name: nameInput.value.trim(), email };
    startButton.disabled = true;
    form.reset();
    byId('start').hidden = true;
    byId('question').hidden = false;
    showQuestion();
  });

  function showQuestion() {
    const index = answers.length;
    const question = questions[index];
    byId('number').textContent = index + 1;
    Array.from(track.children).forEach((segment, i) => segment.classList.toggle('on', i <= index));
    byId('prompt').textContent = question.prompt;
    feedback.textContent = '';
    options.replaceChildren();
    question.options.forEach((text, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      const label = document.createElement('b');
      label.textContent = letters[i];
      button.append(label, text);
      button.addEventListener('click', () => answer(letters[i]));
      options.append(button);
    });

    byId('prompt').focus({ preventScroll: true });
    window.scrollTo(0, 0);
    active = true;
    deadline = Date.now() + duration;
    timeout = setTimeout(() => answer(null), duration);
    tick();
  }

  function drawClock(ms) {
    byId('seconds').textContent = Math.ceil(ms / 1000);
    byId('ring').style.strokeDashoffset = 100 - 100 * ms / duration;
  }

  function tick() {
    if (!active) return;
    const ms = deadline - Date.now();
    if (ms <= 0) return answer(null);
    drawClock(Math.min(duration, ms));
    frame = requestAnimationFrame(tick);
  }

  function answer(choice) {
    if (!active) return;
    active = false;
    clearTimeout(timeout);
    cancelAnimationFrame(frame);
    const ms = Math.max(0, Math.min(duration, deadline - Date.now()));
    if (ms === 0) choice = null;
    const remaining = choice ? Math.ceil(ms / 1000) : 0;
    drawClock(choice ? ms : 0);

    const correct = questions[answers.length].correct;
    answers.push({choice, remaining});
    for (const [i, button] of Array.from(options.children).entries()) {
      button.disabled = true;
      if (letters[i] === correct) button.classList.add('right');
      else if (letters[i] === choice) button.classList.add('wrong');
    }
    feedback.textContent = choice === correct
      ? 'Correct! +' + (10 + remaining) + ' points'
      : (choice ? 'Incorrect' : 'Time’s up') + ' · 0 points';

    setTimeout(() => {
      if (answers.length === questions.length) return finish();
      if (!document.hidden) return showQuestion();
      // An open question still expires in a background tab. Start the next one on return.
      document.addEventListener('visibilitychange', function resume() {
        if (document.hidden) return;
        document.removeEventListener('visibilitychange', resume);
        showQuestion();
      });
    }, 1150);
  }

  function finish() {
    const right = answers.filter((answer, i) => answer.choice === questions[i].correct);
    const base = right.length * 10;
    const bonus = right.reduce((sum, answer) => sum + answer.remaining, 0);
    byId('thanks').textContent = 'Thank you for taking part, ' + player.name.split(/\s+/)[0] + '!';
    byId('correct').textContent = right.length + ' of ' + questions.length;
    byId('base').textContent = base;
    byId('bonus').textContent = '+' + bonus;
    byId('total').textContent = base + bonus;
    byId('question').hidden = true;
    byId('end').hidden = false;
    byId('done').focus({ preventScroll: true });
    window.scrollTo(0, 0);

    document.querySelector('.submission').hidden = false;
    if (!SUBMISSION_URL) {
      byId('notice').textContent = 'Preview only. Results won’t be sent to Google Sheets.';
      return;
    }
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const id = Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
    submission = { id, ...player, answers };
    sendResult();
  }

  async function post(data) {
    const controller = new AbortController();
    const abort = setTimeout(() => controller.abort(), 35000);
    try {
      const response = await fetch(SUBMISSION_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify(data),
        credentials: 'omit',
        signal: controller.signal
      });
      if (!response.ok) throw new Error('Request failed');
      return await response.json();
    } finally {
      clearTimeout(abort);
    }
  }

  async function sendResult() {
    const retry = byId('retry');
    const notice = byId('notice');
    retry.hidden = true;
    notice.textContent = 'Saving your result…';
    try {
      const result = await post(submission);
      if (result.code === 'already_completed') {
        notice.textContent = completedMessage + ' This score was not saved.';
        return;
      }
      if (!result.ok || result.id !== submission.id) throw new Error('Unconfirmed submission');
      notice.textContent = 'Result saved.';
    } catch {
      notice.textContent = 'Couldn’t confirm your result was saved.';
      retry.hidden = false;
    }
  }

  byId('retry').addEventListener('click', sendResult);
})();
