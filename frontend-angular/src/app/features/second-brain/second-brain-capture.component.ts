import { Component } from '@angular/core';

@Component({
  selector: 'app-second-brain-capture',
  standalone: true,
  template: `
    <main>
      <h1>Privates Second Brain</h1>
      <p>Kamera-Eingang für Ananta, Infinity und Luna. Die Datei wird in diesem Gerät verschlüsselt.
        Nur die verschlüsselte Datei in deinen privaten OneDrive-Eingang legen.
        Die Brief- und RAG-Verarbeitung findet am Framework statt, nicht in diesem WebView oder bei einem Anbieter.</p>
      <iframe title="Privater Kamera-Eingang" src="assets/second-brain-capture/index.html?capture=1"
        sandbox="allow-scripts allow-same-origin allow-downloads" allow="camera; web-share" loading="eager"></iframe>
      <p>Falls dein Android-WebView die Dateifreigabe nicht anbietet, öffne die private HTTPS-Kamera-PWA im Browser.
        Die Suche in deinen privaten Briefen erfolgt über den explizit gekoppelten Trio-Companion.</p>
    </main>
  `,
  styles: [`main{padding:1rem;max-width:900px;margin:auto}iframe{display:block;width:100%;height:75vh;min-height:500px;border:0;border-radius:12px;background:#f4f7f5}p{line-height:1.55}`]
})
export class SecondBrainCaptureComponent {}
