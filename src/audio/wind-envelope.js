// Stereo K-weighted RMS measured over 250 ms, eight times per second, after
// trimming and splicing each shipped loop. Both tables use one amplitude scale.
// The fallback uses the same recordings when a browser cannot output audio.
const WIND_LOOPS={
  normal:{duration:43,gain:.0448,mean:.08181435,bins:atob(
    'SUE5Njo5ODs6OTs4Nzs8Ozw+Pjw6Oj4/PD4+PUFBPz5BQkVEQEFEQUBEQkFBQUJAPjxBQT06Ojk2Nzc5ODg8QD49PDo8PDk6P0JCPz1AQkJAPz5CQj0+Pj48Ozo7PDw8Ojs6Oz08OTo8PDw+Ozk7PDs8Ozs8PTw9PTw7Ozo8PTs8Pj08Ojo7PDw9PT09Pj8+PDw8Ozs7PDw8Ozw+PTw8Pj89Pj89PkFBPT9CPz4/QEBAPz8/QUNCQEBCRUVBP0BCRENDQkNCQEJCRENBQkJDQ0FERkRCQkdHREhIR0dHTFBQVVdWV1lZWFVQTk5NUFJRT09RUU9PTktMT1FOTFBSUlNSUFJUU1RYWlxcW1xZV1hZWFRVV1FPUVBRU1VYWlhYXF9hYWFiY2RlZmVkY2NkZGBeXltbWldUVFVUU1FPT1BOS0lKSElKSEdGSkpFR0hIR0ZEQ0NDQkc=')},
  heavy:{duration:16.62,gain:.048,mean:.24454464,bins:atob(
    '1cvAt8TS1s2/xdHL0d/b4tvS3N3Z2sjN5dXFycvOxsPQvrTFxsfIy9jg1c/Eubiut8O6rrjHwsTJxLy7wMvMwcTJv66+z8/k5eTp2d3Z0+v12cTi//fm7fv17uHc17eyt8fg4tnKytfi4Ob37+jk1MzV2OTt4OHi2N3o5d3g18zW2Nfb1w==')}
};

function sampleWindEnvelope(kind,phase,gain) {
  const bins=WIND_LOOPS[kind].bins;
  const position=(phase-Math.floor(phase))*bins.length;
  const i=Math.floor(position),a=bins.charCodeAt(i),b=bins.charCodeAt((i+1)%bins.length);
  return (a+(b-a)*(position-i))*gain/(255*WIND_LOOPS.heavy.gain);
}

export { WIND_LOOPS,sampleWindEnvelope };
