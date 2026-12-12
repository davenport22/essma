const form = document.querySelector('form')
const message = document.querySelector('[role=status]')
const button = form.querySelector('button')
form.onsubmit = async event => {
  event.preventDefault()
  if (button.disabled) return
  button.disabled = true
  message.textContent = 'Saving…'
  try {
    const response = await fetch('/api/waitlist', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify(Object.fromEntries(new FormData(form))),
      signal:AbortSignal.timeout(12000)
    })
    if (response.status === 400) {
      message.textContent = 'Check your email address and try again.'
      return
    }
    if (!response.ok || (await response.json()).saved !== true) throw Error()
    form.reset()
    form.style.display = 'none'
    message.textContent = 'You’re on the Vienna waitlist. See you at the table!'
  } catch {
    message.textContent = 'We couldn’t confirm your signup. Please try again.'
  } finally { button.disabled = false }
}
