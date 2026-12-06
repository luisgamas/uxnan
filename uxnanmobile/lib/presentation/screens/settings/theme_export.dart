import 'dart:io';

import 'dart:ui' show Rect;

import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:uxnan/core/utils/logger.dart';

/// Persists [json] to a temp file and opens the native share sheet so the
/// user can save the theme (or library) JSON to a file location of their
/// choice (Files / Drive / email / etc.). Returns true when the share sheet
/// was shown. Logs + returns false on any I/O or platform failure so the
/// caller can show a fallback snackbar.
///
/// [origin] is the on-screen rectangle of what asked for it: a tablet shows the
/// share sheet as a popover pointing there, and refuses to show one without it.
Future<bool> shareThemeJsonFile({
  required String fileName,
  required String json,
  required Rect origin,
  String? subject,
}) async {
  try {
    final dir = await getTemporaryDirectory();
    final file = File('${dir.path}/$fileName');
    await file.writeAsString(json);
    await Share.shareXFiles(
      [XFile(file.path, mimeType: 'application/json')],
      subject: subject ?? fileName,
      sharePositionOrigin: origin,
    );
    return true;
  } on Object catch (error, stackTrace) {
    AppLogger.warn('theme export to file failed', error, stackTrace);
    return false;
  }
}
