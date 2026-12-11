import assert from 'node:assert/strict'
import { createInterface } from 'node:readline/promises'

export async function answerPermission(page, request) {
  if (process.env.SPEC_MANAGER_RELEASE_INTERACTIVE !== '1' || !process.stdin.isTTY)
    throw Error('Native interaction pending: ' + request.label)
  const terminal = createInterface({input:process.stdin,output:process.stderr})
  try {
    const options = request.options.map((value,i) => (i+1) + '. ' + value)
    const answer = await terminal.question([request.label,request.description,...options,'Choose a number: '].join('\n'))
    const choice = request.options[Number(answer.trim())-1]
    assert.ok(choice,'Invalid native decision')
    await page.getByRole('group',{name:request.label,exact:true}).getByRole('button',{name:choice,exact:true}).click()
  } finally { terminal.close() }
}
