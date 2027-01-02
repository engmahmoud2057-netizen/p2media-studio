const form = document.querySelector('form');
const button = form.querySelector('button');
const msg = document.getElementById('msg');
form.addEventListener('submit', async event => {
  event.preventDefault();
  button.disabled = true;
  msg.textContent = '';
  try {
    const res = await fetch('/api/session', {
      method:'POST', headers:{'Content-Type':'application/json','X-P2media-Dashboard':'1'},
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    if (res.status === 204) {
      location.replace(new URLSearchParams(location.search).get('from')==='astra'?'/astra/':'/');
      return;
    }
    msg.textContent = res.status === 401 ? 'اسم المستخدم أو كلمة المرور غير صحيحة.' : 'تعذّر فتح الجلسة. حاول مرة أخرى.';
  } catch {
    msg.textContent = 'تعذّر الاتصال بالاستوديو. تحقق من اتصالك وحاول مرة أخرى.';
  } finally {
    button.disabled = false;
  }
});
