import test from 'node:test'
import assert from 'node:assert/strict'
import {accountHandle,profileUrl} from '../web/accounts.js'

test('Los enlaces de Instagram solo conservan el perfil',()=>{
  assert.equal(accountHandle('instagram',' https://www.instagram.com/Luna.guion_/?igsh=abc '),'luna.guion_')
  assert.equal(profileUrl('instagram','@Vega_'),'https://www.instagram.com/vega_/')
  for(const value of ['instagram.com/reel/123','instagram.com/p/','a..b','instagram.com.ejemplo.org/voz','https://otro@instagram.com/voz','https://instagram.com/%zz']) {
    assert.equal(profileUrl('instagram',value),null)
  }
})

test('Un canal puede identificarse por usuario o por ID, nunca por vídeo',()=>{
  const id='UC'+'a'.repeat(22)
  assert.equal(accountHandle('youtube','https://m.youtube.com/@Edici%C3%B3n?si=123'),'Edición')
  assert.equal(profileUrl('youtube','@Vega_Voz'),'https://www.youtube.com/@Vega_Voz')
  assert.equal(profileUrl('youtube','youtube.com/channel/'+id),'https://www.youtube.com/channel/'+id)
  for(const value of ['youtu.be/abcd','youtube.com/watch?v=AbC','youtube.com/channel/UCabc','youtube.com/@luna/shorts','https://otro.example/@vega']) {
    assert.equal(profileUrl('youtube',value),null)
  }
})
