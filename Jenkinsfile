// Jenkinsfile: declarative CI pipeline for the campus-notes web application (Activity 14)
pipeline {
  agent any
  options {
    timeout(time: 20, unit: 'MINUTES')
    disableConcurrentBuilds()
    skipDefaultCheckout()
    buildDiscarder(logRotator(numToKeepStr: '20'))
  }
parameters {
  choice(name: 'SECURITY_GATE', choices: ['enforce', 'audit'], description: 'Security Quality Gate mode')
}
  triggers { pollSCM('H/2 * * * *') }
  environment {
    IMAGE  = "campus-notes:ci-${env.BUILD_NUMBER}"
    CI_NET = "cn-ci-${env.BUILD_NUMBER}"
    APP    = "cn-app-${env.BUILD_NUMBER}"
    ARCHIVE_PATH = '/download?file=handbook.txt'
  }
  stages {
    stage('Checkout') {
      steps {
        checkout scm
        sh 'git log --oneline -1'
      }
    }
    stage('Install dependencies') {
      agent {
        docker {
          image 'node:24-slim'
          reuseNode true
        }
      }
      environment {
        npm_config_cache = "${WORKSPACE}/.npm"
      }
      steps {
        sh 'node --version && npm --version'
        sh 'npm ci --no-audit --no-fund'
        sh 'for f in src/*.js; do node --check "$f"; done'
      }
    }
    stage('Unit tests') {
      agent {
        docker {
          image 'node:24-slim'
          reuseNode true
        }
      }
      environment {
        npm_config_cache = "${WORKSPACE}/.npm"
      }
      steps {
        sh 'mkdir -p reports'
        sh 'rm -f reports/unit-tests.xml'
        sh 'npm test -- --test-reporter=spec --test-reporter-destination=stdout --test-reporter=junit --test-reporter-destination=reports/unit-tests.xml'
      }
      post {
        always {
          junit testResults: 'reports/unit-tests.xml', allowEmptyResults: true
        }
      }
    }
stage('SAST') {
  agent {
    docker {
      image 'semgrep/semgrep:1.183.0'
      args '--entrypoint='
      reuseNode true
    }
  }
  environment {
    HOME = "${WORKSPACE}/.ci-home"
    SEMGREP_SEND_METRICS = 'off'
  }
  steps {
    sh '''
      mkdir -p "$HOME"
      semgrep scan --metrics=off \
        --config .semgrep/rules.yml --config .semgrep/lab-extra.yml \
        --json-output=semgrep-report.json src
    '''
  }
  post {
    always { archiveArtifacts artifacts: 'semgrep-report.json', allowEmptyArchive: true }
  }
}
stage('Security Quality Gate') {
  agent {
    docker {
      image 'node:24-slim'
      reuseNode true
    }
  }
  steps {
    script {
      def rc = sh(script: 'node ci/sast-gate.js semgrep-report.json', returnStatus: true)
      if (rc != 0) {
        if (params.SECURITY_GATE == 'audit') {
          unstable("Security Quality Gate failed (exit ${rc}) - accepted in audit mode")
        } else {
          error("Security Quality Gate failed (exit ${rc}): campus-notes does not meet the minimum security standard")
        }
      }
    }
  }
}
    stage('Build image') {
      steps {
        sh 'docker build --pull -t "$IMAGE" .'
      }
    }
    stage('Provision isolated network') {
      steps {
        sh '''
          docker network create --internal "$CI_NET"
          set +x
          export SESSION_SECRET="$(od -An -N32 -tx1 /dev/urandom | tr -d '[:space:]')"
          set -x
          docker run -d --name "$APP" --network "$CI_NET" --network-alias campus-notes -e SESSION_SECRET "$IMAGE"
          test -z "$(docker port "$APP")"
          echo "OK: no published ports"
          test "$(docker network inspect -f '{{.Internal}}' "$CI_NET")" = true
          if docker run --rm --network "$CI_NET" curlimages/curl:8.10.1 -sS -m 5 -o /dev/null https://github.com; then
            echo "ERROR: $CI_NET has outbound access"; exit 1
          fi
          echo "OK: no outbound access from $CI_NET"
        '''
      }
    }
    stage('Smoke test') {
      steps {
        sh '''
          docker run --rm --network "$CI_NET" curlimages/curl:8.10.1 \
            -fsS --retry 20 --retry-delay 1 --retry-all-errors http://campus-notes:3000/health
        '''
      }
    }
    stage('Integration tests') {
      steps {
        sh '''
          docker run --rm -i --network "$CI_NET" \
            -e BASE_URL=http://campus-notes:3000 \
            -e ARCHIVE_PATH \
            node:24-slim node --test-reporter=spec - < integration/endpoints.it.js
        '''
      }
    }
  }
  post {
    always {
      sh '''
        docker rm -f "$APP" >/dev/null 2>&1 || true
        docker network rm "$CI_NET" >/dev/null 2>&1 || true
        docker image rm "$IMAGE" >/dev/null 2>&1 || true
      '''
    }
    failure {
      echo 'Pipeline failed. Read which stage failed before changing anything.'
    }
  }
}
