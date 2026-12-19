const vm = require('node:vm');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const rows = [], notes = [];
const table = {
  getLastRow: () => rows.length,
  getMaxRows: () => 1000,
  getRange(row, column, count, width) {
    assert.ok(column === 1 || column === 3);
    return {
      getValues() {
        return rows.slice(row - 1, row - 1 + count)
          .map(values => values.slice(column - 1, column - 1 + width));
      },
      setValues([values]) {
        if (row > 1) assert.equal(locked,true);
        assert.equal(width, values.length);
        rows[row - 1] = Array.from(values);
        return this;
      },
      setFontWeight() {return this;}, setBackground(){return this;}, setFontColor(){return this;},
      setNumberFormat(){return this;},
      setNote(note) {notes[row - 1] = [note];return this;},
      getNotes() {return notes.slice(row - 1, row - 1 + count);}
    };
  },
  setFrozenRows(){},setColumnWidth(){},setColumnWidths(){}
};
const book = { getSheetByName: () => table, getId: () => 'test' };
let locked = false;
const script = vm.createContext({
  SpreadsheetApp: {getActiveSpreadsheet:()=>book, openById:()=>book, flush(){}},
  PropertiesService: {getScriptProperties:()=>({setProperty(){},getProperty:()=> 'test'})},
  LockService: {getScriptLock:()=>({
    waitLock() {assert.equal(locked,false);locked=true;},
    hasLock() {return locked;}, releaseLock() {locked=false;}
  })},
  ContentService: {createTextOutput: text=>({setMimeType:()=>JSON.parse(text)}),MimeType:{JSON:'json'}},
  console
});
vm.runInContext(fs.readFileSync('Code.gs','utf8'), script);
script.setupQuizSheet();
script.setupQuizSheet();
const send = data => script.doPost({postData:{contents:JSON.stringify(data)}});
const key = [...'ABBCCBC'];

if(require.main === module){
  const header = ['TImestamp','Name','Email',...key.flatMap((_,i)=>['Q'+(i+1)+' Answer','Q'+(i+1)+' Points']),'Total score'];
  assert.deepEqual(rows,[header]);
  const questions = vm.runInNewContext(fs.readFileSync('questions.js','utf8')+'; questions');
  assert.deepEqual(Array.from(questions,q=>q.correct),key);
  const data = {id:'a'.repeat(32),name:'=test',email:'test@example.org',
    answers:key.map(choice=>({choice,remaining:20}))};
  const check = email => send({action:'checkEmail',email});
  assert.deepEqual(check('bad'),{ok:false});
  assert.deepEqual(check(data.email),{ok:true,completed:false});
  assert.deepEqual(check(data.email),{ok:true,completed:false});
  assert.equal(rows.length,1);
  assert.equal(send(data).ok,true);
  assert.deepEqual(check(' TEST@Example.org '),{ok:true,completed:true});
  assert.deepEqual(send({...data,id:'c'.repeat(32),name:'Other',email:' Test@example.ORG '}),
    {ok:false,code:'already_completed'});
  assert.equal(send({...data,email:'different@example.org'}).ok,false);
  assert.equal(send(data).ok,true);
  assert.equal(rows.length,2);
  assert.equal(rows[1][1],"'=test");
  assert.equal(rows[1].at(-1),210);
  data.id='b'.repeat(32);
  data.email='second@example.org';
  assert.deepEqual(check(data.email),{ok:true,completed:false});
  data.answers[0]={choice:null,remaining:0};
  data.answers[1]={choice:'C',remaining:20};
  data.answers[2].remaining=1;
  data.total=999;
  assert.equal(send(data).ok,true);
  assert.deepEqual(rows[2].slice(3),['Timed out',0,'C',0,'B',11,'C',30,'C',30,'B',30,'C',30,131]);
  for(const remaining of [-1,0,21,1.5,'10']){
    data.answers[2].remaining=remaining;
    assert.equal(send(data).ok,false);
  }
  assert.equal(send({...data,answers:[]}).ok,false);
  assert.equal(send({...data,email:'bad'}).ok,false);
  assert.equal(send({}).ok,false);
  assert.equal(locked,false);
  assert.equal(rows.length,3);
  // Results entered before the email check may have mixed case, spaces and no note.
  rows[2][2]='  SECOND@example.org ';
  notes[2]=[''];
  assert.deepEqual(check(data.email),{ok:true,completed:true});
  data.answers[2].remaining=1;
  assert.deepEqual(send(data),{ok:false,code:'already_completed'});
  assert.equal(rows.length,3);
  assert.equal(locked,false);
  rows[0][0]='Other sheet';
  assert.throws(()=>script.setupQuizSheet(),/different headers/);
  console.log('PASS headers, scoring, validation, email checks, duplicate rejection and safe retries');
}
module.exports={send,rows,key};
