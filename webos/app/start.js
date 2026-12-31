// Tor: startsiden sender appen til YouTubes TV-side. Alt annet ligger i webOSUserScripts/userScript.js,
// som webOS legger inn på den siden. (Samme måte som youtube-webos bruker.)
(function () {
    var url = 'https://www.youtube.com/tv?env_forceFullAnimation=1&env_enableWebSpeech=1&env_enableVoice=1';
    // Åpnet med en bestemt video (fra TVens søk eller en annen app)
    try {
        var target = JSON.parse(window.launchParams || '{}').contentTarget;
        if (typeof target === 'string' && target) {
            if (target.indexOf('v=v=') === 0) target = target.substring(2);
            url = target.indexOf('https://www.youtube.com/') === 0 ? target : url + '&' + target;
        }
    } catch (e) { /* vanlig start */ }
    window.location.href = url + (url.indexOf('#') === -1 ? '#/' : '');
})();
