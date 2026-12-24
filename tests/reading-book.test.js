import test from 'node:test';
import assert from 'node:assert/strict';
import {bookGesture} from '../src/reading-book.js';

test('hands keep supporting the book until it reaches the lap, then release',()=>{
  const early=bookGesture(.46,3.4,true,0);
  const middle=bookGesture(1.8,3.4,true,0);
  const landing=bookGesture(3.1,3.4,true,0);
  assert.equal(early.relax,0);
  assert.equal(middle.relax,0);
  assert.ok(landing.relax>.9);
  assert.ok(landing.rest>.99);
});

test('hands recontact the book as it begins to lift from the lap',()=>{
  const start=bookGesture(.47,3.6,false,1);
  const contact=bookGesture(1.2,3.6,false,1);
  const lift=bookGesture(1.4,3.6,false,1);
  assert.ok(start.relax>.99);
  assert.ok(contact.relax<.5);
  assert.ok(contact.rest>.8);
  assert.equal(lift.relax,0);
  assert.ok(lift.rest<.75);
});
