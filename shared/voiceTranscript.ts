// Discard the known transcription credit without removing ordinary mentions
// of CastingWords inside a genuine command or an event note.
export function cleanVoiceTranscript(value:string):string{
 const credit='(?:transcription|transcripton|transcribed)\\s+by\\s+casting\\s*words\\b';
 const punctuation='[\\s.!?,:;“”‘’"\']*';
 return value.replace(new RegExp(`^${punctuation}(?:${credit}${punctuation})+`,'i'),'')
  .replace(new RegExp(`(?:${punctuation}${credit})+${punctuation}$`,'i'),'').trim();
}
