'use strict';

// Tor: sync between two TVs. The leader's page reports to its own service,
// the follower's service fetches that over the LAN.
var http = require('http');
function torSync(app, port) {
  var state = null;
  var receivedAt = 0;
  app.get('/tor/put', function (req, res) {
    state = {
      videoId: String(req.query.v || ''),
      time: Number(req.query.t) || 0,
      paused: req.query.p === '1'
    };
    receivedAt = Date.now();
    res.json({
      ok: true
    });
  });

  // age is measured on the leader's own clock, so the TV clocks need not agree.
  app.get('/tor/state', function (req, res) {
    res.json(state ? Object.assign({
      age: Date.now() - receivedAt
    }, state) : {});
  });
  app.get('/tor/follow', function (req, res) {
    var leader = String(req.query.leader || '');
    if (!/^192\.168\.\d{1,3}\.\d{1,3}$|^127\.0\.0\.1$/.test(leader)) return res.status(400).json({});
    var done = false;
    var reply = function reply(body) {
      if (done) return;
      done = true;
      res.json(body);
    };
    var request = http.get({
      host: leader,
      port: Number(req.query.port) || port,
      path: '/tor/state'
    }, function (r) {
      var data = '';
      r.on('data', function (chunk) {
        data += chunk;
      });
      r.on('end', function () {
        try {
          reply(JSON.parse(data));
        } catch (e) {
          reply({
            error: 'bad reply'
          });
        }
      });
    });
    request.on('error', function () {
      return reply({
        error: 'no contact'
      });
    });
    request.setTimeout(2000, function () {
      request.abort();
      reply({
        error: 'timeout'
      });
    });
  });
}

var dial = require("@patrickkfkan/peer-dial");
var express = require('express');
var cors = require('cors');
var uuid = require('uuid');
var app = express();
var corsOptions = {
  origin: '*',
  methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
  credentials: true,
  optionsSuccessStatus: 204
};
app.use(cors(corsOptions));
var PORT = global.isTizenTube ? 8095 : 8085;
var apps = {
  "YouTube": {
    name: "YouTube",
    state: "stopped",
    allowStop: true,
    pid: null,
    additionalData: {},
    launch: function launch(launchData) {
      var tbPackageId = tizen.application.getAppInfo().packageId;
      tizen.application.launchAppControl(new tizen.ApplicationControl("http://tizen.org/appcontrol/operation/view", null, null, null, [new tizen.ApplicationControlData("module", [JSON.stringify({
        moduleName: 'torsparhell/TizenTube@main',
        moduleType: 'gh',
        args: launchData
      })])]), "".concat(tbPackageId, ".").concat(global.isTizenTube ? 'TizenTubeStandalone' : 'TizenBrewStandalone'));
    }
  }
};
var dialServer = new dial.Server({
  expressApp: app,
  port: PORT,
  prefix: "/dial",
  manufacturer: 'Reis Can',
  modelName: 'TizenBrew',
  friendlyName: "TizenTube (".concat(tizen.systeminfo.getCapability('http://tizen.org/system/model_name'), ")"),
  uuid: uuid.v5(tizen.systeminfo.getCapability('http://tizen.org/system/tizenid'), '4bcbc514-bdd6-4163-8215-316526fd1d9b'),
  delegate: {
    getApp: function getApp(appName) {
      return apps[appName];
    },
    launchApp: function launchApp(appName, launchData, callback) {
      console.log("Got request to launch ".concat(appName, " with launch data: ").concat(launchData));
      var app = apps[appName];
      if (app) {
        var parsedData = launchData.split('&').reduce(function (acc, cur) {
          var parts = cur.split('=');
          var key = parts[0];
          var value = parts[1];
          if (typeof value !== 'undefined') {
            acc[key] = value;
          } else {
            acc[key] = '';
          }
          return acc;
        }, {});
        if (parsedData.yumi) {
          app.additionalData = parsedData;
          app.state = "running";
          callback("");
          return;
        }
        app.pid = "run";
        app.state = "starting";
        app.launch(launchData);
        app.state = "running";
      }
      callback(app.pid);
    },
    stopApp: function stopApp(appName, pid, callback) {
      console.log("Got request to stop ".concat(appName, " with pid: ").concat(pid));
      var app = apps[appName];
      if (app && app.pid === pid) {
        app.pid = null;
        app.state = "stopped";
        callback(true);
      } else {
        callback(false);
      }
    }
  }
});
setInterval(function () {
  tizen.application.getAppsContext(function (appsContext) {
    var tbPackageId = tizen.application.getAppInfo().packageId;
    var app = appsContext.find(function (app) {
      return app.appId === "".concat(tbPackageId, ".").concat(global.isTizenTube ? 'TizenTubeStandalone' : 'TizenBrewStandalone');
    });
    if (!app) {
      apps["YouTube"].state = "stopped";
      apps["YouTube"].pid = null;
      apps["YouTube"].additionalData = {};
    }
  });
}, 5000);
torSync(app, PORT);
app.listen(PORT, function () {
  dialServer.start();
});
