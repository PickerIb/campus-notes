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

    booleanParam(name: 'DEPLOY', defaultValue: false, description: 'Push the tested image and deploy it to the lab host')

    string(name: 'RISK_ACCEPTANCE', defaultValue: '', description: 'Lab risk acceptance reference (required in audit mode)')
  }
  triggers { pollSCM('H/2 * * * *') }
  environment {
    IMAGE  = "campus-notes:ci-${env.BUILD_NUMBER}"
    CI_NET = "cn-ci-${env.BUILD_NUMBER}"
    APP    = "cn-app-${env.BUILD_NUMBER}"
    ARCHIVE_PATH = '/download?file=handbook.txt'

    RELEASE = "docker.io/picker1974/campus-notes:ci-${env.BUILD_NUMBER}"
    DEPLOY_HOST = '192.168.56.101'
    DEPLOY_USER = 'deploy'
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

    stage('Push image') {
      when { expression { params.DEPLOY } }
      steps {
        script {
          if (params.SECURITY_GATE == 'audit' &&
              !params.RISK_ACCEPTANCE?.trim()) {
            error('Deploying in audit mode requires RISK_ACCEPTANCE')
          }

          currentBuild.description = "release ${env.RELEASE} ${params.RISK_ACCEPTANCE ?: ''}".trim()
        }

        withCredentials([usernamePassword(
          credentialsId: 'registry-26RP00962',
          usernameVariable: 'REG_USER',
          passwordVariable: 'REG_PASS'
        )]) {
          sh '''
            set +x
            set -eu

            export DOCKER_CONFIG="$(mktemp -d)"
            trap 'rm -rf "$DOCKER_CONFIG"' EXIT

            echo "$REG_PASS" | docker login "${RELEASE%%/*}" -u "$REG_USER" --password-stdin

            docker tag "$IMAGE" "$RELEASE"
            docker push "$RELEASE"
            docker logout "${RELEASE%%/*}"
          '''
        }
      }
    }

    stage('Deploy') {
      when { expression { params.DEPLOY } }
      steps {
        sshagent(credentials: ['deploy-ssh-26RP00962']) {
          withCredentials([
            string(
              credentialsId: 'session-secret-26RP00962',
              variable: 'SESSION_SECRET'
            ),
            file(
              credentialsId: 'deploy-known-hosts-26RP00962',
              variable: 'KNOWN_HOSTS'
            )
          ]) {
            sh '''
              set +x
              set -eu

              scp -o "UserKnownHostsFile=$KNOWN_HOSTS" \
                  -o StrictHostKeyChecking=yes \
                  -o BatchMode=yes \
                  deploy/deploy.sh \
                  "$DEPLOY_USER@$DEPLOY_HOST:/opt/campus-notes/deploy.sh"

              printf '%s\\n' "$SESSION_SECRET" | \
              ssh -o "UserKnownHostsFile=$KNOWN_HOSTS" \
                  -o StrictHostKeyChecking=yes \
                  -o BatchMode=yes \
                  "$DEPLOY_USER@$DEPLOY_HOST" \
                  "bash /opt/campus-notes/deploy.sh '$RELEASE' '$DEPLOY_HOST'"
            '''
          }
        }
      }
    }

    stage('Verify deployment') {
      when { expression { params.DEPLOY } }
      steps {
        sh '''
          docker run --rm curlimages/curl:8.10.1 \
            -fsS --retry 10 --retry-delay 2 --retry-all-errors \
            "http://$DEPLOY_HOST:3000/health"

          docker run --rm curlimages/curl:8.10.1 \
            -fsSL -o /dev/null \
            -w 'front page HTTP %{http_code}\\n' \
            "http://$DEPLOY_HOST:3000/"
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
        docker image rm "$RELEASE" >/dev/null 2>&1 || true
      '''
    }
    failure {
      echo 'Pipeline failed. Read which stage failed before changing anything.'
    }
  }
}
