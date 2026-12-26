const assert = require('node:assert/strict')
const { once } = require('node:events')
const http = require('node:http')
const { test } = require('node:test')
const App = require('./app')

test('failed Jicofo polls preserve the session until a successful poll ends it', async () => {
  const conference = JSON.stringify({ room: { participants: {} } })
  const replies = [conference, null, 'invalid JSON', conference, '{}']
  const server = http.createServer((req, res) => {
    const reply = replies.shift()
    if (reply === null) {
      res.destroy()
    } else {
      res.end(reply)
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')

  try {
    const app = new App(`http://127.0.0.1:${server.address().port}`, 'ws://localhost', 1000)
    const messages = []
    app.sendData = message => messages.push(message)

    await app.pollJicofo()
    const sessionId = app.conferenceStates.room.statsSessionId
    messages.length = 0

    await app.pollJicofo() // connection reset
    await app.pollJicofo() // invalid JSON
    assert.deepEqual(messages, [])
    assert.equal(app.conferenceStates.room.statsSessionId, sessionId)

    await app.pollJicofo()
    assert.equal(messages.length, 1)
    assert.equal(messages[0].type, 'stats-entry')
    assert.equal(messages[0].statsSessionId, sessionId)

    await app.pollJicofo()
    assert.deepEqual(messages[1], { type: 'close', statsSessionId: sessionId })
  } finally {
    server.close()
  }
})
