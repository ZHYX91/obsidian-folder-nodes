# Folder Nodes

[English](../../README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Русский](README.ru.md) · [Tiếng Việt](README.vi.md) · [العربية](README.ar.md)

Folder Nodes kết hợp thư mục Obsidian với ghi chú Markdown cùng tên. Ví dụ, thư mục A và ghi chú A/A.md tạo thành một nút hoàn chỉnh. Nếu thiếu một phần, plugin sẽ báo “Chưa hoàn chỉnh”, chứ không tự ý tạo hoặc di chuyển tệp.

Đây là hướng dẫn ngắn cho các thao tác thường dùng và những điều cần lưu ý. Xem tài liệu đầy đủ bằng [tiếng Anh](../../README.md) hoặc [tiếng Trung giản thể](README.zh-CN.md) khi cần chi tiết.

## Cài đặt

Mở “Cài đặt → Phần mở rộng của bên thứ ba → Duyệt”, tìm Folder Nodes rồi cài đặt và bật plugin. Nếu chưa có trong danh mục, tải `folder-nodes-<version>.zip` từ [Releases](https://github.com/ZHYX91/obsidian-folder-nodes/releases), rồi giải nén thư mục `folder-nodes` vào `Vault/.obsidian/plugins/`. ZIP đã chứa thư mục của plugin; đừng giải nén vào bên trong `plugins/folder-nodes/`.

Bạn cũng có thể đặt `main.js`, `manifest.json` và `styles.css` cùng một phiên bản trực tiếp vào `Vault/.obsidian/plugins/folder-nodes/`. Tải lại Obsidian và bật plugin. Không trộn tệp từ các phiên bản khác nhau. Khi cập nhật, giữ `data.json` để bảo toàn tùy chọn và quy tắc không quản lý.

## Sử dụng

1. Chọn “Nút mới” để tạo thư mục cùng ghi chú. Nhấp tên thư mục để mở ghi chú nút. Trong “Nội dung nút”, bạn có thể xem nút con, ảnh, video và các tệp khác.
2. Kiểm tra thư mục A có ghi chú A/A.md hay chưa. Nếu thiếu, bạn có thể chủ động tạo phần còn thiếu hoặc đặt thành “Không được quản lý”.
3. Mở đồ thị nút. “Toàn bộ” hiển thị tất cả nút được quản lý, “Cây con” hiển thị nút đã chọn và các nút con, còn “Lân cận” cho thấy khu vực lân cận. Có thể chuyển 2D/3D và bật liên kết giữa các ghi chú.

Trên máy tính, kéo thẻ trong **Nội dung nút** để sắp xếp các nút có cùng nút cha. Để đổi nút cha, thả nút vào thư mục đích trong trình duyệt tệp. Muốn đặt nút ngay trước hoặc sau một nút cùng cấp, hãy bật sắp xếp thủ công cho các nút con của nút cha. Trên Android, dùng menu để di chuyển hoặc sắp xếp nút.

Trong đồ thị 2D trên máy tính, dùng **Sắp xếp lại nút** để sắp xếp các nút con khi nút cha dùng thứ tự thủ công. Để chuyển một nút sang thư mục khác, bật **Đồ thị nút → Cho phép kéo để thay đổi phân cấp nút** (mặc định tắt), thả vào giữa nút cha mới rồi xác nhận đích. Trong mọi đồ thị, chọn một nút có thể di chuyển rồi dùng **Chuyển nút** để di chuyển hoặc sắp xếp thủ công.

Dùng **Sắp xếp album** để chọn thứ tự trong album. **Sao chép tất cả liên kết ảnh** sao chép liên kết của mọi ảnh theo thứ tự đó, kể cả các trang sau. Trong **Chung → Chế độ xem nội dung**, chọn ảnh nhúng hoặc liên kết thường và có thể thêm dòng trống giữa các ảnh. Theo mặc định, mỗi ảnh được sao chép dưới dạng liên kết nhúng trên một dòng riêng, không có dòng trống xen giữa. Ảnh trong thư mục con không được sao chép.

Khi tạo nút từ văn bản đã chọn, hãy kiểm tra tên, nơi tạo và bí danh. Trong phạm vi quản lý, bạn cũng có thể tạo nút từ liên kết nội bộ chưa tồn tại. Vùng chọn đi qua nhiều ô trong bảng Markdown sẽ bị từ chối để tránh làm hỏng bảng. Ví dụ, khi bạn xác nhận tên `Trip`, đoạn văn bản đã chọn trở thành nội dung của `Trip/Trip.md` ở vị trí đã chọn. Trong ghi chú ban đầu, đoạn văn bản đó được thay bằng liên kết đến ghi chú mới.

Nội dung nút hiển thị đường dẫn hiện tại và giải thích trạng thái trống, ẩn, không quản lý hoặc chưa hoàn chỉnh. Các nút có sẵn cho phép mở nút cha hợp lệ, xem quy tắc quản lý, chạy kiểm tra chỉ đọc hoặc hiện nút ẩn trong phiên này. Trong sơ đồ Canvas, phím mũi tên chọn nút gần nhất theo hướng đó trên màn hình; Home và End chọn nút hiển thị đầu tiên và cuối cùng.

Nếu thao tác thất bại sau khi tạo ghi chú, plugin chỉ dọn các tệp vẫn xác định được là do thao tác đó tạo ra và chưa thay đổi. Ghi chú đã mở hoặc chỉnh sửa được giữ lại. Thông báo lỗi nêu các đường dẫn còn lại và lý do: hãy lưu và kiểm tra các tệp trước khi quyết định xóa thủ công.

**Tạo nút thư mục khi mở liên kết chưa có đích** — Mặc định tắt. Khi bật, việc mở liên kết chưa có đích trong phạm vi quản lý sẽ tạo một thư mục và một ghi chú cùng tên. Chỉnh sửa văn bản liên kết không tạo tệp. Nếu Chrono Notes cũng bật tính năng tạo ghi chú từ liên kết, các liên kết định kỳ phù hợp sẽ do Chrono Notes xử lý trước.

## Ảnh minh họa

Các hình minh họa nội dung nút, trình duyệt tệp, đồ thị nút và cài đặt biểu tượng, phần chọn và đặt tên.

![Thanh bên nội dung nút gồm nút con, ảnh và tệp](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-contents-en.png)

![Trình duyệt tệp Obsidian với trạng thái nút](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-explorer-en.png)

![Đồ thị nút hiển thị cây thư mục](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-graph-en.png)

![Thiết lập biểu tượng và giao diện nút](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-settings-icons-en.png)

**Ví dụ cài đặt phần chọn và đặt tên**

Ví dụ này minh họa cài đặt tên và bí danh. Trang hiện tại còn có **Xác nhận trước khi tạo**, được bật mặc định. Khi tạo từ văn bản đã chọn, một bản xem trước riêng hiển thị tên nút, nơi lưu và bí danh. Văn bản đã chọn trở thành nội dung của ghi chú mới.

![Ví dụ cài đặt phần chọn và đặt tên](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-creation-en.png)

## Tính năng

Trình duyệt tệp gốc của Obsidian vẫn được giữ nguyên. Plugin bổ sung thanh bên nội dung nút, đồ thị nút, biểu tượng và chức năng sắp xếp thủ công các nút cùng cấp.

Bạn có thể tạo, đổi tên, di chuyển, hợp nhất, sắp xếp và xóa nút hoàn chỉnh. Trình duyệt tệp gốc của Obsidian không bị thay thế. Nội dung nút chia thành nút con, album ảnh tĩnh và tệp khác. GIF chỉ dùng hình thu nhỏ tĩnh; không có phát video hoặc âm thanh trực tiếp. Đồ thị nút giữ nguyên cây thư mục và có thể hiện thêm liên kết giữa các ghi chú.

## Yêu cầu và tương thích

Cần Obsidian 1.12.7 trở lên.

Plugin hỗ trợ máy tính và Android. Trên Android, hãy dùng menu để di chuyển thư mục. Khả năng tương thích với iOS chưa được kiểm chứng.

## Thiết lập

**Chung**: ngôn ngữ, nút ẩn và trang chủ. **Quản lý**: quy tắc loại trừ, sắp xếp hàng loạt, chuyển đổi thuộc tính và kiểm tra chỉ đọc. **Biểu tượng và giao diện**: kế thừa, vị trí và phông emoji. **Vùng chọn và tên**: xác nhận, bí danh và quy tắc tên. **Đồ thị nút**: số chiều, hướng và hiệu suất. Đổi ngôn ngữ không sửa ghi chú.

Theo mặc định, plugin không quản lý `AGENTS.md` và `CLAUDE.md` ở thư mục gốc của kho, cũng như các tệp Markdown và thư mục có tên bắt đầu bằng `.` hoặc `_`. Bạn có thể đổi các quy tắc này trong phần thiết lập quản lý.

## Thuộc tính folder-nodes

```yaml
folder-nodes:
  - order=manual
  - rank=1024
  - hidden=true
```

Danh sách văn bản `folder-nodes` trong ghi chú nút lưu các thiết lập khác mặc định: `order=manual` bật sắp xếp nút con thủ công, `rank=N` lưu vị trí của chính nút này trong số các nút cùng cấp, còn `hidden=true` ẩn nút và các nút con được quản lý. Không ghi giá trị mặc định; danh sách trống thì xóa thuộc tính. Các trường cũ `folderNodeChildrenSort`, `folderNodeSiblingRank` và `folderNodeHidden` vẫn được đọc. Không tự chuyển đổi khi khởi động. Hãy cập nhật mọi thiết bị, xem trước trong mục “Quản lý” rồi mới xác nhận.

## Thuộc tính icon

Thuộc tính icon của ghi chú nút chấp nhận hình ảnh trong kho, biểu tượng Lucide, một ký tự hoặc emoji theo thứ tự ưu tiên. color: dùng để tô màu chữ/Lucide hoặc làm màu dự phòng. Bạn có thể xem trước trong cài đặt.

```yaml
icon:
  - "[[Assets/project.svg]]"
  - "lucide:folder-tree"
  - 文
  - "color:#7c3aed"
```

## Giới hạn

Hợp nhất sẽ chuyển các mục con từ thư mục nguồn sang thư mục đích, nối nội dung ghi chú nút nguồn vào cuối ghi chú đích, rồi xóa thư mục nguồn theo cách xóa tệp đã chọn trong Obsidian.

**Trước khi hợp nhất nút:** lưu và đóng ghi chú nguồn, đích và mọi ghi chú Markdown sẽ được di chuyển. Kiểm tra trước sẽ từ chối các liên kết tương đối được hỗ trợ như `../Reference.md` nếu đích thay đổi hoặc không thể xác minh cú pháp an toàn, kể cả định nghĩa tham chiếu tương đối có đích ở dòng tiếp theo. Liên kết không được tự động viết lại. Sửa các liên kết được báo trước khi thử lại, giữ bản có thể khôi phục của ghi chú quan trọng và kiểm tra liên kết, tệp đính kèm sau khi hợp nhất thành công.

Nút được nhận dạng bằng đường dẫn hiện tại trong kho, không có ID vĩnh viễn. Không thể dùng README.md, index.md hoặc _A.md thay A/A.md. Hợp nhất sẽ dừng nếu đường dẫn hoặc frontmatter xung đột. Không tải ảnh từ mạng, không tạo ảnh thu nhỏ PDF/video, không xem trước HEIC/HEIF hoặc phát đa phương tiện trực tiếp. Android không có kéo thả kiểu máy tính. Sơ đồ lớn dùng Canvas nhưng vẫn giữ đủ cây phân cấp.

## Quyền riêng tư và an toàn

**Ẩn**: hidden=true trong thuộc tính folder-nodes chỉ ẩn nút và các nút con trong các giao diện của Folder Nodes: trình duyệt tệp, nội dung nút và đồ thị nút. Tìm kiếm hay mở trực tiếp bằng Obsidian vẫn hoạt động. **Không quản lý**: Folder Nodes không thực hiện thao tác thay đổi cấu trúc trên các tệp hoặc thư mục này, nhưng không ẩn hay xóa chúng.

Thao tác di chuyển hoặc xóa thông thường tác động đến tệp hay thư mục được chọn. Tuy nhiên, đổi tên thư mục hoặc ghi chú cùng tên của một nút hoàn chỉnh cũng sẽ đồng bộ tên phần còn lại khi không có xung đột. Thao tác với “nút chứa ghi chú” áp dụng cho cả nút. Sắp xếp hàng loạt và chuyển đổi thuộc tính đều cho xem trước trước khi ghi, còn kiểm tra trạng thái chỉ đọc. Nếu gặp xung đột, plugin dừng thay vì tự đoán cách giải quyết. Xóa nút hoàn chỉnh tuân theo cách xóa tệp được chọn trong Obsidian.

Mọi xử lý đều tại máy: plugin không tải ghi chú lên mạng hay gửi yêu cầu mạng. Chỉ khi bạn chủ động sao chép, liên kết mới được ghi vào bộ nhớ tạm; plugin không bao giờ đọc bộ nhớ tạm. Thiết lập và quy tắc loại trừ được lưu trong data.json.

## Phát triển

Để phát triển, dùng Node.js 24.19.0 và npm 11.17.0. Chạy các lệnh sau. Tài liệu kỹ thuật đầy đủ có bản tiếng Anh và tiếng Trung giản thể.

```bash
npm ci
npm run check
npm run release:check
```

## Hỗ trợ

Câu hỏi: [Q&A](https://github.com/ZHYX91/obsidian-folder-nodes/discussions/categories/q-a). Đề xuất: [Ideas](https://github.com/ZHYX91/obsidian-folder-nodes/discussions/categories/ideas). Báo lỗi: [GitHub Issues](https://github.com/ZHYX91/obsidian-folder-nodes/issues/new/choose). Hãy ghi phiên bản, hệ điều hành và cách tái hiện, nhưng không đăng đường dẫn hoặc nội dung riêng tư.

## Giấy phép

[MIT](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/LICENSE) © ZhengYX
