# 08회차 작성자 검증 기록

검증일: 2026-12-14 (KST)  
환경: Windows NT 10.0.26300.0, Node.js v22.14.0, npm 10.9.2

| 확인 항목                                                                                                      | 실제 결과                                                                                   |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `e48fb30` 부모 대비 diff                                                                                       | `apps/api/src/services/reports.ts`, `apps/api/src/services/cleanup.ts` 추가, 수정·삭제 없음 |
| `git show --format= --check e48fb30`                                                                           | 종료 코드 0                                                                                 |
| 학습 자료 코드 블록                                                                                            | 보고서 2개 블록은 123줄, 정리 2개 블록은 153줄의 기준 파일과 일치                           |
| 현재 HEAD와 기준 커밋의 두 파일                                                                                | 내용 동일                                                                                   |
| `npx tsc --noEmit -p apps/api/tsconfig.json`                                                                   | 현재 HEAD에서 종료 코드 0                                                                   |
| `npx eslint apps/api/src/services/photos.ts apps/api/src/services/reports.ts apps/api/src/services/cleanup.ts` | 현재 HEAD에서 종료 코드 0. 뒤 두 파일이 08회차 대상                                         |

정적 검사는 현재 HEAD에서 실행했다. 기준 커밋만 분리한 Node.js 24 실행 결과가 아니다. 링크 발급·취소·사진 접근과 삭제 정리를 실제 DB나 HTTP로 실행하지 않았다. 토큰의 원문과 SHA-256 해시를 분리하는 Node API는 [공식 crypto 문서](https://nodejs.org/api/crypto.html)에서 확인했다. 이 시점에는 API 라우트와 공유 화면이 없다. PDF는 만들지 않았다.
